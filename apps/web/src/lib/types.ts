export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface TeacherProfile {
  id: string;
  email: string;
  name: string;
  timezone: string;
}

export type DerivedQuizState = 'draft' | 'scheduled' | 'live' | 'completed' | 'archived';
export type QuizStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ResultVisibility = 'IMMEDIATE' | 'AFTER_QUIZ_ENDS' | 'MANUAL_RELEASE' | 'HIDDEN';

export interface AssignedGroupSnapshot {
  groupId: string;
  name: string;
  memberCountAtAssignment: number;
  assignedAt: string;
}

export interface Quiz {
  id: string;
  title: string;
  description: string;
  instructions: string;
  subject: string;
  topic: string;
  difficulty: string;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  maxAttempts: number;
  negativeMarking: boolean;
  passPercentage: number;
  resultVisibility: ResultVisibility;
  showCorrectAnswers: boolean;
  accessCode: string;
  status: QuizStatus;
  derivedState: DerivedQuizState;
  totalMarks: number;
  questionCount: number;
  importId: string | null;
  assignedGroups: AssignedGroupSnapshot[];
  publishedAt: string | null;
  resultsReleasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionOption {
  index: number;
  text: string;
}

export interface TeacherQuestion {
  id: string;
  position: number;
  type: string;
  title: string;
  prompt: string;
  options: QuestionOption[];
  answerKey: number[];
  marks: number;
  negativeMarks: number;
  difficulty: string | null;
  tags: string[];
  courseOutcome: string | null;
  bloomLevel: string | null;
  topic: string | null;
}

export interface SheetReport {
  name: string;
  status: 'PARSED' | 'SKIPPED_NO_HEADER';
  headerRowNumber?: number;
  missingColumns?: string[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  blankRows: number;
}

export interface ExcelImportSummary {
  totalRecords: number;
  valid: number;
  invalid: number;
  duplicate: number;
  blankRows: number;
  totalMarks: number;
  difficultyDistribution: Record<string, number>;
  topicDistribution: Record<string, number>;
  typeDistribution: Record<string, number>;
  warningCount: number;
}

export interface ExcelImport {
  id: string;
  originalFilename: string;
  sha256: string;
  sizeBytes: number;
  status: 'READY' | 'CONFIRMED' | 'FAILED';
  headers: string[];
  sheets: SheetReport[];
  summary: ExcelImportSummary;
  quizId: string | null;
  createdAt: string;
}

export interface ImportRow {
  id: string;
  sheet: string;
  rowNumber: number;
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  raw: Record<string, string>;
  normalized: {
    type: string;
    title: string;
    prompt: string;
    options: QuestionOption[];
    answerKey: number[];
    marks: number;
    negativeMarks: number;
    difficulty: string | null;
    tags: string[];
    courseOutcome: string | null;
    bloomLevel: string | null;
    topic: string | null;
  } | null;
  errors: { code: string; message: string }[];
  warnings: { code: string; message: string }[];
  duplicateOf: { sheet: string; row: number } | null;
}

export interface Group {
  id: string;
  name: string;
  description: string;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMember {
  id: string;
  studentId: string;
  email: string;
  addedAt: string;
}

export interface EmailPreviewResult {
  totalTokens: number;
  valid: string[];
  invalid: { value: string; reason: string }[];
  duplicates: { email: string; count: number }[];
  existingMembers?: string[];
  newMembers?: string[];
}

export interface AssignmentPreviewResult {
  groups: { id: string; name: string; description: string; memberCount: number }[];
  fromGroupsCount: number;
  direct: {
    totalTokens: number;
    valid: string[];
    invalid: { value: string; reason: string }[];
    duplicates: { email: string; count: number }[];
  };
  totalUniqueStudents: number;
  alreadyAssigned: number;
  newAssignments: number;
}

export interface QuizAssignment {
  id: string;
  studentId: string;
  email: string;
  status: 'ACTIVE' | 'REVOKED';
  revokedAt: string | null;
  attemptsUsed: number;
  attemptStatus: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  sources: {
    type: 'GROUP' | 'DIRECT';
    groupId: string | null;
    groupName: string | null;
    assignedAt: string;
  }[];
  createdAt: string;
}

export interface DashboardData {
  overview: {
    totalQuizzes: number;
    draftQuizzes: number;
    publishedQuizzes: number;
    scheduledQuizzes: number;
    liveQuizzes: number;
    completedQuizzes: number;
    totalStudents: number;
    totalGroups: number;
    totalAttempts: number;
    averageScore: number;
  };
  recentQuizzes: {
    id: string;
    title: string;
    accessCode: string;
    status: string;
    derivedState: DerivedQuizState;
    questionCount: number;
    totalMarks: number;
    startAt: string;
    endAt: string;
  }[];
  upcomingQuizzes: {
    id: string;
    title: string;
    accessCode: string;
    startAt: string;
    endAt: string;
    durationMinutes: number;
  }[];
  recentActivity: {
    attemptId: string;
    quizId: string;
    quizTitle: string;
    email: string;
    status: string;
    timestamp: string;
    obtainedMarks: number | null;
    totalMarks: number | null;
    percentage: number | null;
  }[];
  quizPerformance: {
    quizId: string;
    title: string;
    assigned: number;
    completed: number;
    averagePercentage: number;
    completionRate: number;
  }[];
  groupPerformance: {
    groupId: string;
    groupName: string;
    attempts: number;
    averagePercentage: number;
  }[];
}

export interface QuizAnalytics {
  assigned: number;
  attempted: number;
  completed: number;
  notAttempted: number;
  inProgress: number;
  revoked: number;
  totalMarks: number;
  averageScore: number;
  averagePercentage: number;
  highestScore: number;
  lowestScore: number;
  completionRate: number;
  passRate: number;
  averageTimeSeconds: number;
  scoreDistribution: { range: string; count: number }[];
}

export interface QuestionAnalytic {
  questionId: string;
  position: number;
  title: string;
  prompt: string;
  marks: number;
  difficulty: string | null;
  topic: string | null;
  answerKey: number[];
  attempts: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracy: number;
  optionDistribution: {
    index: number;
    text: string;
    count: number;
    isCorrect: boolean;
  }[];
}

export interface QuizReportRow {
  assignmentId: string;
  email: string;
  groups: string[];
  assignmentStatus: string;
  status: 'completed' | 'in_progress' | 'not_attempted' | 'revoked';
  attemptsUsed: number;
  totalMarks: number;
  obtainedMarks: number | null;
  percentage: number | null;
  passed: boolean | null;
  correct: number | null;
  incorrect: number | null;
  unanswered: number | null;
  timeTakenSeconds: number | null;
  submissionType: string | null;
  submittedAt: string | null;
  bestAttemptId: string | null;
}

export interface PublicQuizInfo {
  accessCode: string;
  title: string;
  description: string;
  durationMinutes: number;
  questionCount: number;
  totalMarks: number;
  startAt: string;
  endAt: string;
  availability: 'UPCOMING' | 'LIVE' | 'ENDED';
}

export interface StudentSessionInfo {
  email: string;
  quiz: {
    accessCode: string;
    title: string;
    description: string;
    instructions: string;
    subject: string;
    topic: string;
    difficulty: string;
    durationMinutes: number;
    startAt: string;
    endAt: string;
    maxAttempts: number;
    negativeMarking: boolean;
    passPercentage: number;
    resultVisibility: ResultVisibility;
    totalMarks: number;
    questionCount: number;
  };
  canStart: boolean;
  reason: string | null;
  attemptsUsed: number;
  maxAttempts: number;
  inProgressAttemptId: string | null;
  attempts: {
    id: string;
    attemptNo: number;
    status: string;
    startedAt: string;
    submittedAt: string | null;
    submissionType: string | null;
    resultAvailable: boolean;
  }[];
}

export interface StudentQuestion {
  id: string;
  position: number;
  type: string;
  title: string;
  prompt: string;
  options: QuestionOption[];
  marks: number;
  negativeMarks: number;
  difficulty: string | null;
  topic: string | null;
}

export interface StudentAttemptState {
  attempt: {
    id: string;
    attemptNo: number;
    status: 'IN_PROGRESS' | 'SUBMITTED' | 'AUTO_SUBMITTED';
    startedAt: string;
    deadlineAt: string;
    submittedAt: string | null;
    submissionType: string | null;
    serverNow: string;
  };
  quiz: {
    title: string;
    durationMinutes: number;
    negativeMarking: boolean;
    totalMarks: number;
    questionCount: number;
  };
  questions: StudentQuestion[];
  answers: {
    questionId: string;
    selectedOptions: number[];
    markedForReview: boolean;
    visited: boolean;
    clientSeq: number;
  }[];
}
