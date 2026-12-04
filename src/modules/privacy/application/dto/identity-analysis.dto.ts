export type IdentityAnalysisResponseDto = {
  documentLegible: boolean;
  documentCompatible: boolean;
  nameMatches: boolean | null;
  birthDateMatchesProfile: boolean | null;
  birthDateDetected: boolean;
  adult: boolean | null;
  documentValid: boolean | null;
  dataConsistent: boolean | null;
  ageCheckPassed: boolean;
  documentValidationValid: boolean;
  processingMs: number;
  requiresManualReview: true;
  message: string;
};
