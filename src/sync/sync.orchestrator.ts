import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import * as Y from 'yjs';

/**
 * Estructura de un registro individual dentro del mapa de Yjs.
 * 'v' (value): Es el objeto mapeado { columna: valor }.
 * 't' (timestamp): El momento en que se generó el cambio.
 */
interface SyncRecord {
  v: Record<string, unknown>;
  t: number;
}

/**
 * Representa el contenido de un Y.Map convertido a JSON.
 * La clave es el ID (UUID) del registro.
 */
type SyncTableData = Record<string, SyncRecord>;
export interface SyncableService {
  /**
   * Recibe el objeto mapeado { columna: valor } enviado desde el cliente Tauri.
   */
  upsertFromSync(data: any): Promise<any>;
}

@Injectable()
export class SyncOrchestrator {
  private readonly logger = new Logger(SyncOrchestrator.name);

  constructor(private moduleRef: ModuleRef) {}

  /**
   * Busca dinámicamente el servicio en el contenedor de NestJS por convención.
   * Si la tabla es 'PERSONA', buscará 'PersonasService' o 'PersonaService'.
   */
  private getServiceDynamic(tableName: string): SyncableService | null {
    const name = tableName.toLowerCase();
    const formatted = name.charAt(0).toUpperCase() + name.slice(1);

    const candidates = [
      `${formatted}sService`, // Ej: PersonasService
      `${formatted}Service`, // Ej: PersonaService
    ];

    for (const serviceName of candidates) {
      try {
        // Intentamos obtener el servicio de forma no estricta
        const service = this.moduleRef.get<SyncableService>(serviceName, {
          strict: false,
        });
        if (service && typeof service.upsertFromSync === 'function') {
          return service;
        }
      } catch (e) {
        console.log(e);
        // Continuar si el servicio no existe con este nombre
        continue;
      }
    }
    return null;
  }

  /**
   * Procesa el mapa de Yjs y despacha los registros al servicio correspondiente.
   * No requiere conocer la estructura de los datos, solo los delega.
   */
  async reflectToDatabase(tableName: string, doc: Y.Doc) {
    const service = this.getServiceDynamic(tableName);

    if (!service) {
      this.logger.warn(
        `⚠️ No se encontró un servicio compatible para la tabla: ${tableName}`,
      );
      return;
    }

    const ymap = doc.getMap(tableName);
    const data = ymap.toJSON() as SyncTableData;

    // 'data' es un Record donde la clave es el UUID del registro
    for (const id in data) {
      const record = data[id];

      // 'record.v' contiene el JSON mapeado en el cliente Tauri { columna: valor }
      if (record && record.v) {
        try {
          await service.upsertFromSync(record.v);
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : 'Error desconocido';
          this.logger.error(
            `❌ Error al sincronizar ${tableName} [ID: ${id}]: ${errorMessage}`,
          );
        }
      }
    }
  }
}
