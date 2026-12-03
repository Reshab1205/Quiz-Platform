export interface QuestionOptionItem {
  index: number;
  text: string;
}

export interface GradeableQuestion {
  _id: unknown;
  position: number;
  type: string;
  title: string;
  prompt: string;
  options: QuestionOptionItem[];
  answerKey: number[];
  marks: number;
  negativeMarks: number;
  difficulty?: string | null;
  tags?: string[];
  courseOutcome?: string | null;
  bloomLevel?: string | null;
  topic?: string | null;
}

export interface GradeOutcome {
  isCorrect: boolean;
  awarded: number;
  answered: boolean;
}

export interface StudentQuestionView {
  id: string;
  position: number;
  type: string;
  title: string;
  prompt: string;
  options: QuestionOptionItem[];
  marks: number;
  negativeMarks: number;
  difficulty: string | null;
  topic: string | null;
}

export interface QuestionTypeHandler {
  validateResponse(selected: number[], question: Pick<GradeableQuestion, 'options'>): boolean;
  grade(
    question: Pick<GradeableQuestion, 'answerKey' | 'marks' | 'negativeMarks'>,
    selected: number[],
    negativeEnabled: boolean,
  ): GradeOutcome;
  toStudentView(question: GradeableQuestion): StudentQuestionView;
}

export const QuestionTypeRegistry: Record<string, QuestionTypeHandler> = {
  MCQ_SINGLE: {
    validateResponse(selected: number[], question: Pick<GradeableQuestion, 'options'>): boolean {
      if (!Array.isArray(selected)) return false;
      if (selected.length === 0) return true; // clearing answer is valid
      if (selected.length !== 1) return false;
      const idx = selected[0];
      return (
        Number.isInteger(idx) &&
        question.options.some((opt) => opt.index === idx)
      );
    },

    grade(
      question: Pick<GradeableQuestion, 'answerKey' | 'marks' | 'negativeMarks'>,
      selected: number[],
      negativeEnabled: boolean,
    ): GradeOutcome {
      if (!Array.isArray(selected) || selected.length === 0) {
        return { isCorrect: false, awarded: 0, answered: false };
      }
      const isCorrect =
        selected.length === 1 &&
        question.answerKey.length === 1 &&
        selected[0] === question.answerKey[0];

      if (isCorrect) {
        return { isCorrect: true, awarded: question.marks, answered: true };
      }
      const penalty = negativeEnabled ? Number(question.negativeMarks || 0) : 0;
      return {
        isCorrect: false,
        awarded: penalty > 0 ? -penalty : 0,
        answered: true,
      };
    },

    toStudentView(question: GradeableQuestion): StudentQuestionView {
      return {
        id: String(question._id),
        position: question.position,
        type: question.type,
        title: question.title,
        prompt: question.prompt,
        options: question.options.map((o) => ({ index: o.index, text: o.text })),
        marks: question.marks,
        negativeMarks: question.negativeMarks,
        difficulty: question.difficulty ?? null,
        topic: question.topic ?? null,
      };
    },
  },
};
