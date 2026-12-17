import { describe, expect, it } from 'vitest';
import { DELIVERY_AUDIO_INSTRUCTIONS, MAX_DELIVERY_AUDIO_BYTES, MAX_RECORDING_BYTES, applyAudioDelivery, audioReviewKey, deliveryAudioFormat, findAudioReview, parseDeliveryReviews } from './screening-voice-audio';
import { scoreVoiceRubric } from './screening-scoring';

const rubric = { delivery: 2, language: 3, structure: 3, substance: 4 };

describe('delivery judged from the recording', () => {
  it('replaces only the Delivery level and keeps the 20% weight', () => {
    const out = applyAudioDelivery(rubric, { heard: true, delivery: 4, note: 'Clear and steady.' });
    expect(out.rubric).toEqual({ delivery: 4, language: 3, structure: 3, substance: 4 });
    expect(out.deliveryEvidence).toBe('audio_evaluated');
    expect(out.transcriptDelivery).toBe(2);
    // Two Delivery levels at 20% weight on a four-level scale move the score by 10 points.
    expect(scoreVoiceRubric(out.rubric) - scoreVoiceRubric(rubric)).toBeCloseTo(10);
  });

  it('keeps the transcript level when the recording is missing or cannot be judged', () => {
    expect(applyAudioDelivery(rubric, null, 'No recording was saved.')).toMatchObject({ rubric, deliveryEvidence: 'transcript_only', deliveryAudioIssue: 'No recording was saved.' });
    expect(applyAudioDelivery(rubric, { heard: false, delivery: 1, note: 'Mostly line noise.' })).toMatchObject({ rubric, deliveryEvidence: 'transcript_only' });
  });

  it('tells the listener never to mark down accents and to stay on clarity and intelligibility', () => {
    expect(DELIVERY_AUDIO_INSTRUCTIONS).toMatch(/never lower a level for a regional, national or non-native accent/i);
    expect(DELIVERY_AUDIO_INSTRUCTIONS).toMatch(/CLARITY/);
    expect(DELIVERY_AUDIO_INSTRUCTIONS).toMatch(/Never name, describe or guess the candidate's accent/);
    expect(DELIVERY_AUDIO_INSTRUCTIONS).toMatch(/Do not judge grammar, vocabulary, answer content/);
  });

  it('reads reviews by question number and drops invalid or repeated ones', () => {
    const text = JSON.stringify({ reviews: [
      { question: 1, heard: true, delivery: 3, note: ' Clear. ' },
      { question: 2, heard: true, delivery: 7, note: 'bad level' },
      { question: 1, heard: true, delivery: 1, note: 'repeat' },
      { question: 9, heard: true, delivery: 2, note: 'no such question' },
      { question: 3, heard: false, delivery: 1, note: '' },
    ] });
    expect(parseDeliveryReviews(text, ['a', 'b', 'c'])).toEqual({ a: { heard: true, delivery: 3, note: 'Clear.' }, c: { heard: false, delivery: 1, note: '' } });
    expect(() => parseDeliveryReviews('{}', ['a'])).toThrow();
  });

  it('reuses one listening pass only for the same recordings and questions', () => {
    const key = audioReviewKey(['t/a/call-2.wav', 't/a/call-1.wav'], ['q1', 'q2']);
    expect(key).toBe(audioReviewKey(['t/a/call-1.wav', 't/a/call-2.wav'], ['q1', 'q2']));
    const review = { key, model: 'm', results: { q1: { heard: true, delivery: 3, note: '' } } };
    expect(findAudioReview([{}, null, { audioReview: review }], key)).toBe(review);
    expect(findAudioReview([{ audioReview: review }], audioReviewKey(['t/a/call-1.wav'], ['q1', 'q2']))).toBeNull();
  });

  it('recognises saved recording types', () => {
    expect(deliveryAudioFormat('t/a/call-1.WAV')).toBe('wav');
    expect(deliveryAudioFormat('t/a/q.webm')).toBe('webm');
    expect(deliveryAudioFormat('t/a/call-1.flac')).toBe('flac');
    expect(deliveryAudioFormat('t/a/q.txt')).toBeNull();
  });
  it('keeps and reviews a 12-minute FLAC interview', () => {
    const twelveMinuteFlac = 12 * 2.2 * 1024 * 1024; // Bolna FLAC runs about 2.2 MB a minute
    expect(MAX_RECORDING_BYTES).toBe(50 * 1024 * 1024);
    expect(twelveMinuteFlac).toBeLessThan(MAX_DELIVERY_AUDIO_BYTES);
    expect(MAX_DELIVERY_AUDIO_BYTES).toBeLessThanOrEqual(MAX_RECORDING_BYTES);
  });
});
