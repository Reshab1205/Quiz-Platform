import { QuestionTypeRegistry } from './question-type-registry';

describe('QuestionTypeRegistry (MCQ_SINGLE)', () => {
  const handler = QuestionTypeRegistry.MCQ_SINGLE;
  const sampleQ = {
    _id: '507f1f77bcf86cd799439011',
    position: 1,
    type: 'MCQ_SINGLE',
    title: 'Sample',
    prompt: 'What is 2+2?',
    options: [
      { index: 1, text: '3' },
      { index: 2, text: '4' },
      { index: 3, text: '5' },
    ],
    answerKey: [2],
    marks: 2,
    negativeMarks: 0.5,
  };

  it('validates responses', () => {
    expect(handler.validateResponse([], sampleQ)).toBe(true);
    expect(handler.validateResponse([2], sampleQ)).toBe(true);
    expect(handler.validateResponse([4], sampleQ)).toBe(false);
    expect(handler.validateResponse([1, 2], sampleQ)).toBe(false);
  });

  it('grades correct, incorrect with/without negative marking, and unanswered', () => {
    expect(handler.grade(sampleQ, [2], true)).toEqual({
      isCorrect: true,
      awarded: 2,
      answered: true,
    });
    expect(handler.grade(sampleQ, [1], true)).toEqual({
      isCorrect: false,
      awarded: -0.5,
      answered: true,
    });
    expect(handler.grade(sampleQ, [1], false)).toEqual({
      isCorrect: false,
      awarded: 0,
      answered: true,
    });
    expect(handler.grade(sampleQ, [], true)).toEqual({
      isCorrect: false,
      awarded: 0,
      answered: false,
    });
  });

  it('never leaks answerKey in student view', () => {
    const view = handler.toStudentView(sampleQ);
    expect(view).not.toHaveProperty('answerKey');
    expect(view.options).toHaveLength(3);
  });
});
