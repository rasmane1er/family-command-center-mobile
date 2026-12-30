import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent } from '@testing-library/react-native';
import { AddExpenseModal } from '../AddExpenseModal';
import { useFinanceStore } from '../../../store/useFinanceStore';
import * as manualTransactionService from '../../../services/manualTransactionService';
import * as budgetService from '../../../services/budgetService';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
jest.mock('../../../services/manualTransactionService');
jest.mock('../../../services/budgetService');

const create = manualTransactionService.createManualTransaction as jest.Mock;
const budgets = [{ id: 'b1', familyId: 'f', category: 'Groceries', monthlyLimit: 500, spent: 0, month: '2026-12' }];

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(new Date(2026, 11, 20, 9, 30));
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  create.mockReset().mockResolvedValue({});
  (budgetService.fetchBudgets as jest.Mock).mockResolvedValue({ budgets });
  useFinanceStore.setState({ budgets: budgets as any, transactions: [] });
});
afterEach(() => jest.useRealTimers());

async function fill(screen: Awaited<ReturnType<typeof render>>) {
  await fireEvent.changeText(screen.getByLabelText('Amount'), '12,50');
  await fireEvent.press(screen.getByText('Groceries'));
}

it('saves the amount against the chosen budget on the chosen day', async () => {
  const onClose = jest.fn();
  const screen = await render(<AddExpenseModal visible onClose={onClose} />);
  await fill(screen);
  await fireEvent.press(screen.getByLabelText('Date: December 20th, 2026'));
  await fireEvent.press(screen.getByLabelText('December 3rd, 2026'));
  await fireEvent.press(screen.getByText('Save Expense'));

  expect(create).toHaveBeenCalledWith(expect.objectContaining({
    amount: 12.5, type: 'expense', category: 'Groceries', description: 'Groceries',
    date: new Date(2026, 11, 3, 12).toISOString(),
  }));
  expect(onClose).toHaveBeenCalled();
});

it('does not offer days that have not happened yet', async () => {
  const screen = await render(<AddExpenseModal visible onClose={jest.fn()} />);
  await fireEvent.press(screen.getByLabelText('Date: December 20th, 2026'));
  expect(screen.getByLabelText('December 21st, 2026').props.accessibilityState.disabled).toBe(true);
});

it('keeps the form open when the server does not save it', async () => {
  create.mockRejectedValue(new Error('offline'));
  const onClose = jest.fn();
  const screen = await render(<AddExpenseModal visible onClose={onClose} />);
  await fill(screen);
  await fireEvent.press(screen.getByText('Save Expense'));

  expect(onClose).not.toHaveBeenCalled();
  expect(Alert.alert).toHaveBeenCalledWith('Could not save the expense', expect.any(String));
  expect(useFinanceStore.getState().transactions).toHaveLength(0);
});
