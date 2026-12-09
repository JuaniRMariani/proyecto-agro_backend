import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CowTransferStatus } from '../cow-transfer-status.enum';

export class CowTransferResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  cowId: string;

  @ApiProperty({ example: '530' })
  tagNumber: string;

  @ApiProperty({ format: 'uuid' })
  fromUserId: string;

  @ApiProperty({ example: 'Juan Perez' })
  fromUserName: string;

  @ApiProperty({ format: 'uuid' })
  toUserId: string;

  @ApiPropertyOptional({ example: 'Venta del lote 3' })
  reason: string | null;

  @ApiProperty({ enum: CowTransferStatus, example: CowTransferStatus.PENDING })
  status: CowTransferStatus;

  @ApiProperty({ example: '2026-01-22T00:00:00.000Z' })
  createdAt: Date;

  @ApiPropertyOptional({ example: '2026-01-23T00:00:00.000Z' })
  respondedAt: Date | null;

  constructor(partial: Partial<CowTransferResponseDto>) {
    Object.assign(this, partial);
  }
}
