import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service'; // Ajusta la ruta a tu PrismaService
import * as Y from 'yjs';

// Definimos una interfaz para los payloads de sincronización para evitar errores de tipo 'never'
export interface YjsSyncPayload {
  doc_id: string;
  table_name: string;
  state: string;
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  // 🔧 Utilidades para Node.js (usamos Buffer en lugar de atob/btoa)
  private decodeTextToState(base64Str: string): Uint8Array {
    return Buffer.from(base64Str, 'base64');
  }

  private encodeStateToText(updateBytes: Uint8Array): string {
    return Buffer.from(updateBytes).toString('base64');
  }

  /**
   * ⬆️ Recibe los documentos sucios del cliente Tauri, los fusiona en Yjs y
   * refleja los cambios crudos en las tablas de negocio de Postgres.
   */
  async processUpdate(docs: Array<YjsSyncPayload>) {
    this.logger.log(
      `Recibidos ${docs.length} documentos para actualizar e impactar en DB.`,
    );

    // Usamos una transacción interactiva para asegurar "todo o nada"
    await this.prisma.$transaction(async (tx) => {
      // 🛡️ Desactivar validación de Llaves Foráneas (Equivalente a PRAGMA foreign_keys = OFF)
      // Nota: En PostgreSQL esto suele requerir permisos de superusuario.
      await tx.$executeRawUnsafe(`SET session_replication_role = 'replica';`);

      try {
        for (const incomingDoc of docs) {
          const { doc_id, table_name, state: incomingStateText } = incomingDoc;

          const yDoc = new Y.Doc();

          // 1. Consultamos el estado local previo (YjsDoc)
          const existingDoc = await tx.yjs_docs.findUnique({
            where: { doc_id: doc_id },
          });

          const oldStateText = existingDoc ? existingDoc.state : null;

          if (oldStateText) {
            Y.applyUpdate(yDoc, this.decodeTextToState(oldStateText));
          }

          // 2. Mezclamos con el delta remoto
          const incomingBytes = this.decodeTextToState(incomingStateText);
          Y.applyUpdate(yDoc, incomingBytes);

          // 3. Volvemos a codificar el estado ya fusionado
          const mergedStateText = this.encodeStateToText(
            Y.encodeStateAsUpdate(yDoc),
          );

          // Solo escribimos en base de datos si hubo un cambio real
          if (mergedStateText !== oldStateText) {
            // A. Actualizamos la tabla de metadatos YjsDoc
            await tx.yjs_docs.upsert({
              where: { doc_id },
              update: { state: mergedStateText },
              create: {
                doc_id,
                table_name,
                state: mergedStateText,
              },
            });

            // B. Extraemos la data para la tabla de negocio real
            const yMap = yDoc.getMap(table_name);
            const jsonFila = yMap.toJSON();

            // C. Reflejo en la tabla de negocio
            if (jsonFila.__deleted) {
              // Ya te dejé preparada la consulta para cuando uses borrados lógicos o físicos
              const deleteSql = `DELETE FROM "${table_name}" WHERE "id" = $1;`;
              await tx.$executeRawUnsafe(deleteSql, doc_id);
            } else {
              const columns = Object.keys(jsonFila);
              const values = Object.values(jsonFila);

              if (!columns.includes('id')) {
                columns.push('id');
                values.push(doc_id);
              }

              // Preparamos los nombres de columnas y los placeholders (ej: $1, $2, $3)
              const colNames = columns.map((c) => `"${c}"`).join(', ');
              const placeholders = columns
                .map((_, i) => `$${i + 1}`)
                .join(', ');

              // Para PostgreSQL simulamos el INSERT OR REPLACE con ON CONFLICT DO UPDATE SET
              const updateSets = columns
                .filter((c) => c !== 'id') // No actualizamos el ID sobre sí mismo
                .map((c) => `"${c}" = EXCLUDED."${c}"`)
                .join(', ');

              let upsertSql = `INSERT INTO "${table_name}" (${colNames}) VALUES (${placeholders})`;

              if (updateSets.length > 0) {
                upsertSql += ` ON CONFLICT ("id") DO UPDATE SET ${updateSets};`;
              } else {
                upsertSql += ` ON CONFLICT ("id") DO NOTHING;`; // Por si solo tiene la columna ID
              }

              // Ejecutamos la consulta dinámica pasando los valores para prevenir inyección SQL
              await tx.$executeRawUnsafe(upsertSql, ...values);
            }
          }
        }
      } catch (error) {
        this.logger.error(
          '❌ Error ejecutando la sincronización masiva en BD:',
          error,
        );
        throw error;
      } finally {
        // 🛡️ Volvemos a activar las validaciones y constraints normalmente
        await tx.$executeRawUnsafe(`SET session_replication_role = 'origin';`);
      }
    });

    this.logger.log(`✅ Sincronización masiva procesada con éxito.`);
    return { success: true };
  }

  /**
   * ⬇️ Envía los documentos del servidor hacia el cliente Tauri (Optimizando ancho de banda)
   */
  async getDocsToDownload(
    localVectors: Array<{
      doc_id: string;
      table_name: string;
      stateVector: string;
    }>,
  ) {
    // 1. Traemos todos los documentos.
    const serverDocs = await this.prisma.yjs_docs.findMany({
      select: {
        doc_id: true,
        table_name: true,
        state: true,
      },
    });

    // 2. Indexamos los vectores que nos envió el cliente para búsqueda en O(1)
    const clientVectorsMap = new Map<string, Uint8Array>();
    if (localVectors && localVectors.length > 0) {
      for (const v of localVectors) {
        clientVectorsMap.set(v.doc_id, this.decodeTextToState(v.stateVector));
      }
    }

    // ✅ SOLUCIÓN AL ERROR: Definimos explícitamente el tipo del array
    const docsToSend: YjsSyncPayload[] = [];

    // 3. Comparamos lo que tiene el servidor vs lo que nos reporta el cliente
    for (const sDoc of serverDocs) {
      const clientVector = clientVectorsMap.get(sDoc.doc_id);

      if (!clientVector) {
        // 🔴 El cliente NO TIENE este documento. Mandamos historial completo.
        docsToSend.push({
          doc_id: sDoc.doc_id,
          table_name: sDoc.table_name,
          state: sDoc.state,
        });
      } else {
        // 🟡 El cliente SÍ LO TIENE. Calculamos el Delta (Diferencia)
        const serverYDoc = new Y.Doc();
        Y.applyUpdate(serverYDoc, this.decodeTextToState(sDoc.state));

        const updateDiffBytes = Y.encodeStateAsUpdate(serverYDoc, clientVector);

        // Solo enviamos si el delta tiene contenido real (más de 2 bytes)
        if (updateDiffBytes.length > 2) {
          docsToSend.push({
            doc_id: sDoc.doc_id,
            table_name: sDoc.table_name,
            state: this.encodeStateToText(updateDiffBytes),
          });
        }
      }
    }

    this.logger.log(
      `Enviando ${docsToSend.length} deltas/documentos al cliente.`,
    );

    return { docs: docsToSend };
  }
}
