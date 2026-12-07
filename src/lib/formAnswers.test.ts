import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formAnswers, formEmail, readableFormText } from './formAnswers.ts';

const live = {
  Ad: 'New Leads ad',
  Email: 'a@b.com',
  Campaign: 'Kingdom Valley new video 04-12-26',
  Submitted: '2026-12-07T07:51:40+0000',
  'file_ke_badle_aap_kya_lena_chahte_hain?': 'apartment',
  'aap_ki_file_ki_kitni_payment_ho_chuki_hai?': 'aadhi_se_kam',
};

test('a live Meta lead shows the two answers, readable, and not the ad columns', () => {
  assert.deepEqual(formAnswers(live), [
    { question: 'File ke badle aap kya lena chahte hain?', answer: 'Apartment' },
    { question: 'Aap ki file ki kitni payment ho chuki hai?', answer: 'Aadhi se kam' },
  ]);
});

test('ordinary text is left as typed; empty answers are dropped', () => {
  assert.equal(readableFormText('I want a 5 marla plot'), 'I want a 5 marla plot');
  assert.deepEqual(formAnswers({ 'Budget?': '', 'Plot size': '10 marla' }), [
    { question: 'Plot size', answer: '10 marla' },
  ]);
  assert.deepEqual(formAnswers(undefined), []);
});

test('the email falls back to the one on the form', () => {
  assert.equal(formEmail(null, live), 'a@b.com');
  assert.equal(formEmail('x@y.com', live), 'x@y.com');
  assert.equal(formEmail(null, {}), null);
});
