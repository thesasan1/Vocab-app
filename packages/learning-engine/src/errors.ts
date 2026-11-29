export type LearningErrorCode =
  | 'CYCLE_MISMATCH'
  | 'CYCLE_NOT_IN_PROGRESS'
  | 'REVIEW_NOT_DUE'
  | 'INVALID_STAGE'
  | 'INVALID_STATUS_TRANSITION'
  | 'MASTERY_CRITERIA_NOT_MET'
  | 'REVIEW_BEFORE_CYCLE_START';

export class LearningEngineError extends Error {
  constructor(
    public readonly code: LearningErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LearningEngineError';
  }
}
