import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SupportConfig {
  propertyId: string;
  widgetId: string;
  enabled: boolean;
}

/**
 * SupportService
 *
 * Provides Tawk.to widget configuration for the frontend.
 * Reads TAWK_PROPERTY_ID and TAWK_WIDGET_ID from environment variables.
 */
@Injectable()
export class SupportService {
  private readonly propertyId: string;
  private readonly widgetId: string;

  constructor(private readonly configService: ConfigService) {
    this.propertyId = this.configService.get<string>('TAWK_PROPERTY_ID', '');
    this.widgetId = this.configService.get<string>('TAWK_WIDGET_ID', '');
  }

  getConfig(): SupportConfig {
    const enabled = Boolean(this.propertyId && this.widgetId);
    return {
      propertyId: this.propertyId,
      widgetId: this.widgetId,
      enabled,
    };
  }
}
