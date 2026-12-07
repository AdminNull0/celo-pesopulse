import type { ContractStatus } from '../core/celoRpc';
import type { CorridorRow } from '../core/fxEngine';

export type WorkspaceView = 'overview' | 'desk' | 'matrix' | 'registry';

export interface HealthResponse {
  status: string;
  chainId: number;
  blockNumber: number;
  payTo: string;
  x402Facilitator: { status?: string; upstream?: { durationMs?: number } };
  aiGatewayConfigured: boolean;
  contracts: ContractStatus[];
}

export interface CorridorsResponse {
  fxUpdatedAtUtc: string;
  corridors: CorridorRow[];
  x402SupportedAssetsCount: number;
}

export interface MainnetProofItem {
  label: string;
  txHash: string;
  standard: string;
  blockNumber?: number;
  detail: string;
}

export interface MainnetProofBundle {
  network: string;
  chainId: number;
  status: string;
  deployerAddress: string;
  erc8004AgentId: string | null;
  erc8004TxHash: string | null;
  proofs: MainnetProofItem[];
}

export interface ConnectedWalletState {
  address: `0x${string}`;
  chainIdHex: string;
  celoBalance: string;
}
