/**
 * Read-only ERP integration adapter contract (implemented in Enterprise Phase 8).
 * Community Edition defines only the interface so core modules stay ERP-agnostic.
 */
export type ErpVendor = 'odoo' | 'sap' | 'dynamics_365' | 'erpnext';

export interface ErpConnectionConfig {
  vendor: ErpVendor;
  baseUrl: string;
  database?: string;
  apiProtocol?: 'json2' | 'jsonrpc' | 'xmlrpc' | 'odata' | 'rest';
  credentialRef: string;
}

export interface ErpConnectionStatus {
  ok: boolean;
  serverVersion?: string;
  protocolUsed?: string;
  message?: string;
}

export interface ErpModuleDescriptor {
  key: string;
  label: string;
  installed: boolean;
}

export interface ErpReadQuery {
  model: string;
  fields: string[];
  filters?: Record<string, unknown>;
  limit?: number;
  offset?: number;
}

export interface ErpRecordBatch {
  model: string;
  records: Array<Record<string, unknown>>;
  totalEstimated?: number;
}

export interface ErpIntegrationAdapter {
  readonly vendor: ErpVendor;
  readonly readOnlyEnforced: true;
  testConnection(config: ErpConnectionConfig): Promise<ErpConnectionStatus>;
  listModules(config: ErpConnectionConfig): Promise<ErpModuleDescriptor[]>;
  fetchReadOnlyRecords(
    config: ErpConnectionConfig,
    query: ErpReadQuery,
  ): Promise<ErpRecordBatch>;
}
