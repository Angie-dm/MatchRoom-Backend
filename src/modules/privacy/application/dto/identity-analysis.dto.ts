export type IdentityAnalysisResponseDto = {
  documentLegible: boolean;
  documentCompatible: boolean;
  nameMatches: boolean | null;
  birthDateMatches: boolean | null;
  adult: boolean | null;
  expirationDetected: boolean;
  requiresManualReview: true;
  message: string;
};
