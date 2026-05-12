import { Controller, Post, Body, HttpCode, HttpStatus } from '@nestjs/common';
import { SyncService } from './sync.service';
import { Public } from '../common/public.decorator';
@Public()
@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  // POST http://localhost:3001/api/sync/update
  // El cliente sube sus documentos sucios (dirty)
  @Post('update')
  @HttpCode(HttpStatus.OK)
  async uploadChanges(
    @Body('docs')
    docs: Array<{ doc_id: string; table_name: string; state: string }>,
  ) {
    if (!docs || !Array.isArray(docs)) {
      return {
        success: false,
        message: 'Formato inválido. Se esperaba un array de docs.',
      };
    }
    return this.syncService.processUpdate(docs);
  }

  // POST http://localhost:3001/api/sync/download
  // El cliente pide actualizaciones enviando sus Vectores de Estado
  // Usamos POST en lugar de GET porque el body con los stateVectors puede ser grande
  @Post('download')
  @HttpCode(HttpStatus.OK)
  async downloadChanges(
    @Body('localVectors')
    localVectors: Array<{
      doc_id: string;
      table_name: string;
      stateVector: string;
    }>,
  ) {
    // Si el cliente es totalmente nuevo, localVectors podría venir vacío o undefined,
    // y el servicio enviará todo.
    return this.syncService.getDocsToDownload(localVectors || []);
  }
}
