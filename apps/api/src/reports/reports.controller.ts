import { Controller, Get, Query } from '@nestjs/common';

import { RequirePermission } from '../auth/require-permission.decorator';
import { ReportSummaryQueryDto } from './dto/report-summary-query.dto';
import type { ReportProgram, ReportSummary } from './reports.service';
import { ReportsService } from './reports.service';

@Controller('reports')
@RequirePermission('reports.read')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** GET /reports/summary — indicadores del rango y programa. */
  @Get('summary')
  summary(@Query() query: ReportSummaryQueryDto): Promise<ReportSummary> {
    return this.reports.summary(query);
  }

  /** GET /reports/programs — certificados agrupados por programa académico. */
  @Get('programs')
  byProgram(): Promise<ReportProgram[]> {
    return this.reports.byProgram();
  }
}
