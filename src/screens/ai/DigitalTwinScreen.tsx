import React, { useState, useRef, useEffect } from 'react';
import { ChatInputBar } from '../../components/ai/ChatInputBar';
import { useVoiceInput } from '../../hooks/useVoiceInput';
import { AIResetMenu } from '../../components/ai/AIResetMenu';
import { View, Text, StyleSheet, ScrollView, Pressable, Dimensions, Alert, ActivityIndicator, Platform } from 'react-native';
import { KeyboardAvoidingView } from '../../components/common/KeyboardAvoidingView';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polygon, Circle, Line, Text as SvgText } from 'react-native-svg';
import { colors } from '../../theme/colors';
import { Card } from '../../components/common/Card';
import { ProgressBar } from '../../components/common/ProgressBar';
import { useFamilyStore } from '../../store/useFamilyStore';
import { useFinanceStore } from '../../store/useFinanceStore';
import { useOperationsStore } from '../../store/useOperationsStore';
import { useGuardianStore } from '../../store/useGuardianStore';
import { useMoodStore } from '../../store/useMoodStore';
import { useHealthStore } from '../../store/useHealthStore';
import { useSleepStore } from '../../store/useSleepStore';
import { useWorkoutStore } from '../../store/useWorkoutStore';
import { useSchoolStore } from '../../store/useSchoolStore';
import { useChoreStore } from '../../store/useChoreStore';
import { useDigitalTwinStore } from '../../store/useDigitalTwinStore';
import { chatWithDigitalTwin, AIMessage } from '../../services/aiService';
import { CollapsibleHeader } from '../../components/common/CollapsibleHeader';
import { useTabBarInset } from '../../hooks/useTabBarInset';
import { useTranslation } from 'react-i18next';
import { SubscriptionGate } from '../../components/common/SubscriptionGate';

const { width } = Dimensions.get('window');

const RADAR_SIZE = width - 80;
const RADAR_CENTER = RADAR_SIZE / 2;
const RADAR_RADIUS = RADAR_SIZE / 2 - 30;

interface DimensionConfig {
  label: string;
  value: number;
  prediction: number;
  icon: string;
  color: string;
}

interface PredictionItem {
  icon: string;
  title: string;
  description: string;
  impact: number;
  category: string;
}

const DIMENSION_ROUTES: Record<string, string> = {
  Financial: 'Finance',
  Productivity: 'Tasks',
  Safety: 'Guardian',
  Home: 'Operations',
  Wellness: 'Health',
  Harmony: 'Family',
};

function useDigitalTwinScores(): { dimensions: DimensionConfig[]; predictions: PredictionItem[] } {
  const members = useFamilyStore((s) => s.members);
  const tasks = useFamilyStore((s) => s.tasks);
  const bills = useFinanceStore((s) => s.bills);
  const accounts = useFinanceStore((s) => s.accounts);
  const monthlyIncome = useFinanceStore((s) => s.monthlyIncome);
  const monthlyExpenses = useFinanceStore((s) => s.monthlyExpenses);
  const financialGoals = useFinanceStore((s) => s.financialGoals);
  const pantryItems = useOperationsStore((s) => s.pantryItems);
  const vehicles = useOperationsStore((s) => s.vehicles);
  const sosAlerts = useGuardianStore((s) => s.sosAlerts);
  const approvalRequests = useGuardianStore((s) => s.approvalRequests);
  const screenTimeRules = useGuardianStore((s) => s.screenTimeRules);
  const moodEntries = useMoodStore((s) => s.entries);
  const sleepLogs = useSleepStore((s) => s.logs);
  const workouts = useWorkoutStore((s) => s.workouts);
  const healthRecords = useHealthStore((s) => s.records);
  const chores = useChoreStore((s) => s.chores);
  const schoolAssignments = useSchoolStore((s) => s.assignments);

  const today = new Date();
  const cutoff7 = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const cutoff14 = new Date(today.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const cutoff30 = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  // Financial Health (0-100)
  let financial = 50;
  const overdueBills = bills.filter((b) => b.status !== 'paid' && new Date(b.dueDate) < today);
  financial -= Math.min(30, overdueBills.length * 10);
  const positiveAccounts = accounts.filter((a) => a.balance > 0);
  financial += Math.min(20, positiveAccounts.length > 0 ? 20 : 0);
  if (monthlyExpenses > 0 && monthlyIncome > monthlyExpenses) financial += 30;
  if (financialGoals.length > 0) financial += 10;
  financial = Math.max(0, Math.min(100, financial));

  // Productivity (0-100)
  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const completionRate = totalTasks > 0 ? (completedTasks / totalTasks) * 100 : 50;
  let productivity = 50 + completionRate * 0.5;
  const overdueTasks = tasks.filter((t) => t.status !== 'completed' && t.dueDate && new Date(t.dueDate) < today);
  productivity -= Math.min(25, overdueTasks.length * 5);
  productivity = Math.max(0, Math.min(100, productivity));

  // Safety (0-100)
  let safety = 70;
  const unresolvedSOS = sosAlerts.filter((a) => !a.isResolved);
  safety -= Math.min(40, unresolvedSOS.length * 20);
  const pendingApprovals = approvalRequests.filter((r) => r.status === 'pending');
  safety -= Math.min(20, pendingApprovals.length * 5);
  if (screenTimeRules.length > 0) safety += 10;
  safety = Math.max(0, Math.min(100, safety));

  // Home (0-100)
  let home = 80;
  const in30Days = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
  const vehiclesOverdue = vehicles.filter((v) => v.nextService && new Date(v.nextService) < today);
  home -= vehiclesOverdue.length * 15;
  const vehiclesDueSoon = vehicles.filter((v) => v.nextService && new Date(v.nextService) <= in30Days && new Date(v.nextService) >= today);
  home -= vehiclesDueSoon.length * 5;
  const lowPantry = pantryItems.filter((p) => p.minQuantity !== undefined && p.quantity <= p.minQuantity);
  home -= Math.min(20, lowPantry.length * 3);
  home = Math.max(0, Math.min(100, home));

  // Wellness (0-100) — multi-factor
  let wellness = 50;
  const recentSleepLogs = sleepLogs.filter((l) => l.date >= cutoff7);
  if (recentSleepLogs.length > 0) {
    const avgSleep = recentSleepLogs.reduce((s, l) => s + l.durationHours, 0) / recentSleepLogs.length;
    if (avgSleep >= 7 && avgSleep <= 9) wellness += 20;
    else if (avgSleep >= 6) wellness += 10;
  }
  const recentWorkouts = workouts.filter((w) => w.date >= cutoff14);
  wellness += Math.min(20, recentWorkouts.length * 4);
  const recentHealthRecords = healthRecords.filter((r) => r.date >= cutoff30);
  if (recentHealthRecords.length > 0) wellness += 10;
  const children = members.filter((m) => m.role === 'child');
  const childrenWithRules = children.filter((c) => screenTimeRules.some((r) => r.memberId === c.id));
  wellness += childrenWithRules.length * 5;
  wellness = Math.max(0, Math.min(100, wellness));

  // Harmony (0-100) — mood-based
  let harmony = 60;
  const recentMoodEntries = moodEntries.filter((e) => e.date >= cutoff14);
  if (recentMoodEntries.length > 0) {
    const avgMood = recentMoodEntries.reduce((s, e) => s + e.level, 0) / recentMoodEntries.length;
    harmony = Math.round((avgMood / 5) * 100);
  }
  const recentCompletedChores = chores.filter((c) => c.lastCompletedDate && c.lastCompletedDate >= cutoff7);
  harmony += Math.min(10, recentCompletedChores.length * 2);
  harmony = Math.max(0, Math.min(100, harmony));

  // Realistic predictions — reflect actual trajectory, not always-positive
  const financialPrediction = overdueBills.length > 0
    ? Math.max(0, Math.round(financial - 3))
    : Math.min(100, Math.round(financial + 6));
  const productivityPrediction = completionRate > 80
    ? Math.min(100, Math.round(productivity + 8))
    : Math.min(100, Math.round(productivity + 2));
  const safetyPrediction = unresolvedSOS.length > 0
    ? Math.round(safety)
    : Math.min(100, Math.round(safety + 5));
  const homePrediction = Math.min(100, Math.round(home + 4));
  const wellnessPrediction = Math.min(100, Math.round(wellness + 3));
  const harmonyPrediction = Math.min(100, Math.round(harmony + 2));

  const dimensions: DimensionConfig[] = [
    { label: 'Financial', value: Math.round(financial), prediction: financialPrediction, icon: 'wallet', color: '#27AE60' },
    { label: 'Productivity', value: Math.round(productivity), prediction: productivityPrediction, icon: 'checkmark-circle', color: '#F5A623' },
    { label: 'Safety', value: Math.round(safety), prediction: safetyPrediction, icon: 'shield', color: '#2980B9' },
    { label: 'Home', value: Math.round(home), prediction: homePrediction, icon: 'home', color: '#E74C3C' },
    { label: 'Wellness', value: Math.round(wellness), prediction: wellnessPrediction, icon: 'heart', color: '#8E44AD' },
    { label: 'Harmony', value: Math.round(harmony), prediction: harmonyPrediction, icon: 'musical-notes', color: '#F39C12' },
  ];

  // Dynamic predictions
  const predictions: PredictionItem[] = [];
  if (overdueBills.length > 0) {
    predictions.push({
      icon: '💸',
      title: 'Bill Overdue',
      description: `${overdueBills.length} bill${overdueBills.length !== 1 ? 's' : ''} need attention`,
      impact: -5,
      category: 'financial',
    });
  }
  if (vehiclesOverdue.length > 0 || vehiclesDueSoon.length > 0) {
    predictions.push({
      icon: '🚗',
      title: 'Vehicle Service Due',
      description: 'Maintenance needed soon',
      impact: -3,
      category: 'home',
    });
  }
  if (lowPantry.length > 3) {
    predictions.push({
      icon: '🛒',
      title: 'Restock Pantry',
      description: `${lowPantry.length} items running low`,
      impact: -2,
      category: 'home',
    });
  }

  const overdueAssignments = schoolAssignments.filter(
    (a) => a.status !== 'completed' && a.dueDate && new Date(a.dueDate) < today
  );
  if (overdueAssignments.length > 0) {
    predictions.push({
      icon: '📚',
      title: 'Overdue Schoolwork',
      description: `${overdueAssignments.length} assignment${overdueAssignments.length !== 1 ? 's' : ''} past due date`,
      impact: -4,
      category: 'productivity',
    });
  }

  if (unresolvedSOS.length > 0) {
    predictions.push({
      icon: '🚨',
      title: 'SOS Alert Unresolved',
      description: `${unresolvedSOS.length} safety alert${unresolvedSOS.length !== 1 ? 's' : ''} need review`,
      impact: -8,
      category: 'safety',
    });
  }

  const highestDim = [...dimensions].sort((a, b) => b.value - a.value)[0];
  if (highestDim) {
    predictions.push({
      icon: '🌟',
      title: `Strong ${highestDim.label}`,
      description: `Your ${highestDim.label.toLowerCase()} score of ${highestDim.value} is excellent — keep it up!`,
      impact: 5,
      category: highestDim.label.toLowerCase(),
    });
  }

  if (completionRate > 80 && totalTasks >= 5) {
    predictions.push({
      icon: '✅',
      title: 'High Task Completion',
      description: `${Math.round(completionRate)}% completion rate — productivity trending upward`,
      impact: 8,
      category: 'productivity',
    });
  }

  return { dimensions, predictions };
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

interface WhatIfScenario {
  scenario: string;
  impact: string;
  effect: string;
  icon: string;
  color: string;
  positive: boolean;
}

function useWhatIfScenarios(): WhatIfScenario[] {
  const monthlyExpenses = useFinanceStore((s) => s.monthlyExpenses);
  const financialGoals = useFinanceStore((s) => s.financialGoals);
  const bills = useFinanceStore((s) => s.bills);
  const subjects = useSchoolStore((s) => s.subjects);
  const screenTimeRules = useGuardianStore((s) => s.screenTimeRules);
  const members = useFamilyStore((s) => s.members);
  const workouts = useWorkoutStore((s) => s.workouts);

  const today = new Date();
  const cutoff14 = new Date(today.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const scenarios: WhatIfScenario[] = [];

  if (monthlyExpenses > 0) {
    const monthlySavingsFromCut = Math.round(monthlyExpenses * 0.1);
    const activeGoal = financialGoals.find((g) => !g.isCompleted && g.targetAmount > g.savedAmount);
    let effect = `That's $${(monthlySavingsFromCut * 12).toLocaleString()}/year back in your pocket.`;
    if (activeGoal) {
      const remaining = activeGoal.targetAmount - activeGoal.savedAmount;
      const monthsAtCurrentPace = monthlySavingsFromCut > 0 ? Math.ceil(remaining / monthlySavingsFromCut) : null;
      if (monthsAtCurrentPace) {
        effect = `Could reach your "${activeGoal.name}" goal about ${monthsAtCurrentPace} month${monthsAtCurrentPace === 1 ? '' : 's'} sooner.`;
      }
    }
    scenarios.push({
      scenario: 'Cut monthly spending by 10%', impact: `+$${monthlySavingsFromCut.toLocaleString()}/month`,
      effect, icon: 'trending-down', color: '#27AE60', positive: true,
    });
  }

  const nonAutoPayBills = bills.filter((b) => !b.isAutoPay && b.status !== 'paid');
  if (nonAutoPayBills.length > 0) {
    scenarios.push({
      scenario: 'Automate bill payments', impact: `${nonAutoPayBills.length} bill${nonAutoPayBills.length === 1 ? '' : 's'} at risk of late fees`,
      effect: 'Turning on autopay for these would remove the risk of missing a due date.',
      icon: 'card', color: '#F5A623', positive: true,
    });
  }

  const lowGradeSubjects = subjects.filter((s) => {
    if (s.gradeEntries.length === 0) return false;
    const avg = s.gradeEntries.reduce((sum, g) => sum + (g.score / g.maxScore) * 100, 0) / s.gradeEntries.length;
    return avg < 70;
  });
  if (lowGradeSubjects.length > 0) {
    scenarios.push({
      scenario: 'Add weekly homework check-ins',
      impact: `${lowGradeSubjects.length} subject${lowGradeSubjects.length !== 1 ? 's' : ''} below 70%`,
      effect: 'A 30-min weekly review session typically improves grades by 1 letter grade within 6 weeks.',
      icon: 'school', color: '#8E44AD', positive: true,
    });
  }

  const childMembers = members.filter((m) => m.role === 'child');
  const unprotectedChildren = childMembers.filter((c) => !screenTimeRules.some((r) => r.memberId === c.id));
  if (unprotectedChildren.length > 0) {
    scenarios.push({
      scenario: 'Enable screen time rules for all children',
      impact: `${unprotectedChildren.length} child${unprotectedChildren.length !== 1 ? 'ren' : ''} unprotected`,
      effect: 'Screen time limits reduce device usage by an average of 47% and improve sleep quality.',
      icon: 'phone-portrait', color: '#2980B9', positive: true,
    });
  }

  const recentWorkouts = workouts.filter((w) => w.date >= cutoff14);
  if (recentWorkouts.length < 3) {
    scenarios.push({
      scenario: 'Schedule 3 workouts per week',
      impact: 'Currently below recommended activity',
      effect: 'Regular exercise improves family mood scores by 22% and reduces stress indicators.',
      icon: 'fitness', color: '#27AE60', positive: true,
    });
  }

  return scenarios;
}

interface RealPattern {
  pattern: string;
  detail: string;
  icon: string;
  color: string;
}

function useRealPatterns(): RealPattern[] {
  const tasks = useFamilyStore((s) => s.tasks);
  const transactions = useFinanceStore((s) => s.transactions);
  const moodEntries = useMoodStore((s) => s.entries);

  const patterns: RealPattern[] = [];

  const completedTasks = tasks.filter((t) => t.completedAt);
  if (completedTasks.length >= 7) {
    const byDay = Array(7).fill(0);
    completedTasks.forEach((t) => byDay[new Date(t.completedAt as string).getDay()]++);
    const avg = completedTasks.length / 7;
    const maxDay = byDay.indexOf(Math.max(...byDay));
    const pctAbove = avg > 0 ? Math.round(((byDay[maxDay] - avg) / avg) * 100) : 0;
    if (pctAbove >= 15) {
      patterns.push({ pattern: 'Peak Productivity', detail: `Your family completes ${pctAbove}% more tasks on ${DAY_NAMES[maxDay]}s`, icon: 'trending-up', color: '#27AE60' });
    }
  }

  const expenses = transactions.filter((t) => t.type === 'expense');
  if (expenses.length >= 7) {
    const byDay = Array(7).fill(0);
    expenses.forEach((t) => { byDay[new Date(t.date).getDay()] += t.amount; });
    const avg = byDay.reduce((a, b) => a + b, 0) / 7;
    const maxDay = byDay.indexOf(Math.max(...byDay));
    const pctAbove = avg > 0 ? Math.round(((byDay[maxDay] - avg) / avg) * 100) : 0;
    if (pctAbove >= 15) {
      patterns.push({ pattern: 'Spending Trigger', detail: `Spending is ${pctAbove}% higher than average on ${DAY_NAMES[maxDay]}s`, icon: 'card', color: '#E74C3C' });
    }
  }

  if (moodEntries.length >= 7) {
    const byDay: number[][] = Array.from({ length: 7 }, () => []);
    moodEntries.forEach((e) => byDay[new Date(e.date).getDay()].push(e.level));
    const dayAverages = byDay.map((levels, i) => (levels.length > 0 ? { i, avg: levels.reduce((a, b) => a + b, 0) / levels.length } : null)).filter((d): d is { i: number; avg: number } => d !== null);
    if (dayAverages.length >= 3) {
      const best = dayAverages.sort((a, b) => b.avg - a.avg)[0];
      patterns.push({ pattern: 'Best Mood Days', detail: `Family mood tends to be highest on ${DAY_NAMES[best.i]}s`, icon: 'happy', color: '#8E44AD' });
    }
  }

  return patterns;
}

function getPolygonPoints(values: number[], centerX: number, centerY: number, radius: number): string {
  return values.map((val, i) => {
    const angle = (i * 2 * Math.PI) / values.length - Math.PI / 2;
    const r = (val / 100) * radius;
    const x = centerX + r * Math.cos(angle);
    const y = centerY + r * Math.sin(angle);
    return `${x},${y}`;
  }).join(' ');
}

function getLabelPosition(i: number, total: number, centerX: number, centerY: number, radius: number) {
  const angle = (i * 2 * Math.PI) / total - Math.PI / 2;
  const r = radius + 18;
  return { x: centerX + r * Math.cos(angle), y: centerY + r * Math.sin(angle) };
}

export function DigitalTwinScreen({ navigation }: { navigation: { goBack: () => void; navigate: (s: string) => void } }) {
  const { t } = useTranslation('ai');
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const [tab, setTab] = useState<'twin' | 'predict' | 'whatif' | 'chat'>('twin');
  const [chatInput, setChatInput] = useState('');
  const voice = useVoiceInput({ onResult: (text) => handleChatSend(text) });
  const [chatHistory, setChatHistory] = useState<AIMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSuggestions, setChatSuggestions] = useState<string[]>([]);
  const chatScrollRef = useRef<ScrollView>(null);
  const members = useFamilyStore((s) => s.members);
  const { monthlyIncome, monthlyExpenses } = useFinanceStore();
  const { recordSnapshot, getTrend } = useDigitalTwinStore();

  const { dimensions: DIMENSIONS_CONFIG, predictions: PREDICTIONS } = useDigitalTwinScores();
  const WHAT_IF_SCENARIOS = useWhatIfScenarios();
  const PATTERNS = useRealPatterns();

  const overallScore = Math.round(DIMENSIONS_CONFIG.reduce((s, d) => s + d.value, 0) / DIMENSIONS_CONFIG.length);
  const predictedScore = Math.round(DIMENSIONS_CONFIG.reduce((s, d) => s + d.prediction, 0) / DIMENSIONS_CONFIG.length);

  useEffect(() => {
    if (DIMENSIONS_CONFIG.length > 0) {
      recordSnapshot({
        overall: overallScore,
        financial: DIMENSIONS_CONFIG.find((d) => d.label === 'Financial')?.value ?? 0,
        productivity: DIMENSIONS_CONFIG.find((d) => d.label === 'Productivity')?.value ?? 0,
        safety: DIMENSIONS_CONFIG.find((d) => d.label === 'Safety')?.value ?? 0,
        home: DIMENSIONS_CONFIG.find((d) => d.label === 'Home')?.value ?? 0,
        wellness: DIMENSIONS_CONFIG.find((d) => d.label === 'Wellness')?.value ?? 0,
      });
    }
  }, [overallScore]);

  const trend = getTrend();

  const buildFamilyContext = () => {
    return {
      overallScore,
      dimensions: DIMENSIONS_CONFIG.map((d) => ({ name: d.label, current: d.value, forecast: d.prediction })),
      patterns: PATTERNS.map((p) => p.detail),
      actionItems: PREDICTIONS.filter((p) => p.impact < 0).map((p) => p.title + ': ' + p.description),
      strengths: PREDICTIONS.filter((p) => p.impact > 0).map((p) => p.title),
      familySize: members.length,
      financialSummary: {
        monthlyIncome,
        monthlyExpenses,
        savingsRate: monthlyIncome > 0 ? Math.round(((monthlyIncome - monthlyExpenses) / monthlyIncome) * 100) : 0,
      },
      whatIfOpportunities: WHAT_IF_SCENARIOS.map((s) => s.scenario + ' → ' + s.effect),
    };
  };

  const handleChatSend = async (text?: string) => {
    const msg = text ?? chatInput.trim();
    if (!msg || chatLoading) return;
    setChatInput('');
    const newHistory: AIMessage[] = [...chatHistory, { role: 'user', content: msg }];
    setChatHistory(newHistory);
    setChatLoading(true);
    setChatSuggestions([]);
    setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
    const familyData = buildFamilyContext();
    const dims = DIMENSIONS_CONFIG;
    const contextStr = `Family Digital Twin Report:\nOverall Health Score: ${overallScore}/100\nDimensions: ${dims.map((d) => `${d.label}: ${d.value}`).join(', ')}\nKey Issues: ${PREDICTIONS.filter((p) => p.impact < 0).map((p) => p.title).join(', ') || 'None'}\nPatterns: ${PATTERNS.map((p) => p.detail).join('; ') || 'Insufficient data'}`;
    const result = await chatWithDigitalTwin({ message: msg, history: chatHistory, familyData, context: contextStr });
    setChatHistory([...newHistory, { role: 'model', content: result.reply }]);
    setChatSuggestions(result.suggestions);
    setChatLoading(false);
    setTimeout(() => chatScrollRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const currentValues = DIMENSIONS_CONFIG.map((d) => d.value);
  const predictedValues = DIMENSIONS_CONFIG.map((d) => d.prediction);
  const maxPoints = DIMENSIONS_CONFIG.map((_, i) => {
    const angle = (i * 2 * Math.PI) / DIMENSIONS_CONFIG.length - Math.PI / 2;
    return {
      x: RADAR_CENTER + RADAR_RADIUS * Math.cos(angle),
      y: RADAR_CENTER + RADAR_RADIUS * Math.sin(angle),
    };
  });

  const screenHeader = (
    <LinearGradient colors={['#0D0D2B', '#1A1A4E', '#2D2D8F']} style={[styles.header, { paddingTop: insets.top + 6 }]}>
      <View style={styles.headerRow}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={styles.back}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{t('ai.digitalTwin')}</Text>
          <Text style={styles.headerSub}>{t('ai.screens.digitalTwin.headerSub')}</Text>
        </View>
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreBadgeText}>{overallScore}</Text>
        </View>
        {trend !== 0 && (
          <View style={{ alignItems: 'center', marginLeft: 8 }}>
            <Ionicons name={trend > 0 ? 'trending-up' : 'trending-down'} size={16} color={trend > 0 ? '#4EECD0' : '#FF6B6B'} />
            <Text style={{ color: trend > 0 ? '#4EECD0' : '#FF6B6B', fontSize: 9, fontWeight: '700' }}>
              {trend > 0 ? '+' : ''}{trend}
            </Text>
          </View>
        )}
        <AIResetMenu actions={[
          { label: t('ai.screens.digitalTwin.resetClearChatLabel'), description: t('ai.screens.digitalTwin.resetClearChatDesc'), icon: 'chatbubble-outline', danger: true, onPress: () => setChatHistory([]) },
        ]} />
      </View>

      <View style={styles.twinStats}>
        <View style={styles.twinStat}>
          <Text style={styles.twinStatValue}>{overallScore}</Text>
          <Text style={styles.twinStatLabel}>{t('ai.screens.digitalTwin.statCurrent')}</Text>
        </View>
        <Ionicons name="arrow-forward" size={20} color="rgba(255,255,255,0.4)" />
        <View style={styles.twinStat}>
          <Text style={[styles.twinStatValue, { color: '#4EECD0' }]}>{predictedScore}</Text>
          <Text style={styles.twinStatLabel}>{t('ai.screens.digitalTwin.statForecast')}</Text>
        </View>
        <Ionicons name="arrow-forward" size={20} color="rgba(255,255,255,0.4)" />
        <View style={styles.twinStat}>
          <Text style={[styles.twinStatValue, { color: '#FFD166' }]}>{members.length}</Text>
          <Text style={styles.twinStatLabel}>{t('ai.screens.digitalTwin.statMembers')}</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {(['twin', 'predict', 'whatif', 'chat'] as const).map((tabKey) => (
          <Pressable accessibilityRole="button" key={tabKey} onPress={() => setTab(tabKey)} style={[styles.tab, tab === tabKey && styles.tabActive]}>
            <Text style={[styles.tabText, tab === tabKey && styles.tabTextActive]}>
              {tabKey === 'twin' ? t('ai.screens.digitalTwin.tabDna') : tabKey === 'predict' ? t('ai.screens.digitalTwin.tabPredict') : tabKey === 'whatif' ? t('ai.screens.digitalTwin.tabWhatif') : t('ai.screens.digitalTwin.tabChat')}
            </Text>
          </Pressable>
        ))}
      </View>
    </LinearGradient>
  );

  const screenCompact = (
    <LinearGradient
      colors={['#0D0D2B', '#2D2D8F']}
      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ paddingTop: insets.top, paddingBottom: 10, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
    >
      <Pressable accessibilityRole="button" onPress={() => navigation.goBack()} style={{ padding: 8, marginRight: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 20 }}>
        <Ionicons name="arrow-back" size={22} color="#fff" />
      </Pressable>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800', letterSpacing: -0.3 }}>{t('ai.screens.digitalTwin.compactTitle')}</Text>
      <View />
    </LinearGradient>
  );

  return (
    <SubscriptionGate requiredTier="family_pro" featureName="Digital Twin">
      <View style={styles.container}>
        <StatusBar style="light" />

        <KeyboardAvoidingView
          style={styles.flex}
          behavior="padding"
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <CollapsibleHeader fullHeader={screenHeader} compactHeader={screenCompact}>
            {({ onScroll, onScrollEndDrag, onMomentumScrollEnd, scrollEventThrottle, contentPaddingTop }) => (
              <ScrollView
                ref={tab === 'chat' ? chatScrollRef : undefined}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={[
                  styles.content,
                  {
                    paddingTop: contentPaddingTop,
                    paddingBottom: tab === 'chat' ? tabBarInset + 98 : 100,
                  },
                ]}
                onScroll={onScroll}
                onScrollEndDrag={onScrollEndDrag}
                onMomentumScrollEnd={onMomentumScrollEnd}
                scrollEventThrottle={scrollEventThrottle}
              >
                {tab === 'twin' && (
                  <>
                    <View style={styles.quickAskRow}>
                      <Text style={styles.quickAskLabel}>Ask AI:</Text>
                      {["What's my biggest risk?", 'How do I improve?', 'Predict next month'].map((q) => (
                        <Pressable accessibilityRole="button" key={q} onPress={() => { setTab('chat'); handleChatSend(q); }} style={styles.quickAskChip}>
                          <Text style={styles.quickAskChipText}>{q}</Text>
                        </Pressable>
                      ))}
                    </View>

                    <Text style={styles.sectionTitle}>{t('ai.screens.digitalTwin.sectionDna')}</Text>
                    <Card variant="elevated" style={styles.radarCard}>
                      <Svg width={RADAR_SIZE} height={RADAR_SIZE}>
                        {[0.25, 0.5, 0.75, 1].map((pct) => (
                          <Circle key={pct} cx={RADAR_CENTER} cy={RADAR_CENTER} r={RADAR_RADIUS * pct} fill="none" stroke="#E5E7EB" strokeWidth={1} />
                        ))}
                        {maxPoints.map((pt, i) => (
                          <Line key={i} x1={RADAR_CENTER} y1={RADAR_CENTER} x2={pt.x} y2={pt.y} stroke="#E5E7EB" strokeWidth={1} />
                        ))}
                        <Polygon
                          points={getPolygonPoints(predictedValues, RADAR_CENTER, RADAR_CENTER, RADAR_RADIUS)}
                          fill="#4EECD0"
                          fillOpacity={0.12}
                          stroke="#4EECD0"
                          strokeWidth={1.5}
                        />
                        <Polygon
                          points={getPolygonPoints(currentValues, RADAR_CENTER, RADAR_CENTER, RADAR_RADIUS)}
                          fill={colors.primary}
                          fillOpacity={0.2}
                          stroke={colors.primary}
                          strokeWidth={2}
                        />
                        {DIMENSIONS_CONFIG.map((d, i) => {
                          const pos = getLabelPosition(i, DIMENSIONS_CONFIG.length, RADAR_CENTER, RADAR_CENTER, RADAR_RADIUS);
                          return (
                            <SvgText key={d.label} x={pos.x} y={pos.y + 4} textAnchor="middle" fontSize={11} fontWeight="bold" fill={d.color}>
                              {d.label}
                            </SvgText>
                          );
                        })}
                      </Svg>
                      <View style={styles.radarLegend}>
                        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: colors.primary }]} /><Text style={styles.legendText}>{t('ai.screens.digitalTwin.legendCurrent')}</Text></View>
                        <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: '#4EECD0' }]} /><Text style={styles.legendText}>{t('ai.screens.digitalTwin.legendForecast')}</Text></View>
                      </View>
                    </Card>

                    <Text style={styles.sectionTitle}>{t('ai.screens.digitalTwin.sectionDimensionBreakdown')}</Text>
                    {DIMENSIONS_CONFIG.map((d) => (
                      <Pressable accessibilityRole="button" key={d.label} onPress={() => navigation.navigate(DIMENSION_ROUTES[d.label] ?? 'Home')}>
                        <Card variant="elevated" style={styles.dimCard}>
                          <View style={styles.dimRow}>
                            <View style={[styles.dimIcon, { backgroundColor: d.color + '20' }]}>
                              <Ionicons name={d.icon as keyof typeof Ionicons.glyphMap} size={18} color={d.color} />
                            </View>
                            <View style={{ flex: 1, marginLeft: 12 }}>
                              <View style={styles.dimHeader}>
                                <Text style={styles.dimLabel}>{d.label}</Text>
                                <View style={styles.dimScores}>
                                  <Text style={styles.dimCurrent}>{d.value}</Text>
                                  <Ionicons name="arrow-forward" size={12} color={colors.textMuted} />
                                  <Text style={[styles.dimPredicted, { color: d.color }]}>{d.prediction}</Text>
                                </View>
                              </View>
                              <ProgressBar progress={d.value / 100} color={d.color} height={5} />
                            </View>
                            <Ionicons name="chevron-forward" size={14} color={colors.textMuted} style={{ marginLeft: 8 }} />
                          </View>
                        </Card>
                      </Pressable>
                    ))}

                    <Text style={styles.sectionTitle}>{t('ai.screens.digitalTwin.sectionPatterns')}</Text>
                    {PATTERNS.length === 0 && (
                      <Text style={styles.emptyStateText}>
                        {t('ai.screens.digitalTwin.patternsEmpty')}
                      </Text>
                    )}
                    {PATTERNS.map((p, i) => (
                      <Card key={i} variant="elevated" style={styles.patternCard}>
                        <View style={styles.patternRow}>
                          <View style={[styles.patternIcon, { backgroundColor: p.color + '20' }]}>
                            <Ionicons name={p.icon as keyof typeof Ionicons.glyphMap} size={18} color={p.color} />
                          </View>
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <Text style={styles.patternTitle}>{p.pattern}</Text>
                            <Text style={styles.patternDetail}>{p.detail}</Text>
                          </View>
                        </View>
                      </Card>
                    ))}
                  </>
                )}

                {tab === 'predict' && (
                  <>
                    <Card variant="elevated" style={styles.predictHero}>
                      <Text style={styles.predictHeroTitle}>{t('ai.screens.digitalTwin.predictHeroTitle')}</Text>
                      <Text style={styles.predictHeroDesc}>
                        {t('ai.screens.digitalTwin.predictHeroDesc', {
                          trend: predictedScore > overallScore ? t('ai.screens.digitalTwin.trendUpward') : t('ai.screens.digitalTwin.trendDownward'),
                          score: predictedScore,
                        })}
                      </Text>
                      <View style={styles.predictScoreRow}>
                        <View style={styles.predictScore}>
                          <Text style={styles.predictScoreLabel}>{t('ai.screens.digitalTwin.predictNow')}</Text>
                          <Text style={styles.predictScoreValue}>{overallScore}</Text>
                        </View>
                        <View style={styles.predictArrow}>
                          <Ionicons name="trending-up" size={32} color="#4EECD0" />
                        </View>
                        <View style={styles.predictScore}>
                          <Text style={styles.predictScoreLabel}>{t('ai.screens.digitalTwin.predict30Days')}</Text>
                          <Text style={[styles.predictScoreValue, { color: '#4EECD0' }]}>{predictedScore}</Text>
                        </View>
                      </View>
                    </Card>

                    <Text style={styles.sectionTitle}>{t('ai.screens.digitalTwin.sectionPredictions')}</Text>
                    {PREDICTIONS.map((p, i) => (
                      <Card key={i} variant="elevated" style={styles.predCard}>
                        <View style={styles.predRow}>
                          <View style={[styles.predIcon, { backgroundColor: p.impact > 0 ? '#D5F5E3' : '#FDEDEC' }]}>
                            <Text style={{ fontSize: 18 }}>{p.icon}</Text>
                          </View>
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <View style={styles.predHeader}>
                              <Text style={styles.predTimeframe}>{p.category.toUpperCase()}</Text>
                              <View style={[styles.confidenceBadge, { backgroundColor: p.impact > 0 ? '#D5F5E3' : '#FDEDEC' }]}>
                                <Text style={[styles.confidenceText, { color: p.impact > 0 ? '#27AE60' : '#E74C3C' }]}>
                                  {p.impact > 0 ? '+' : ''}{p.impact} pts
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.predTitle}>{p.title}</Text>
                            <Text style={styles.predPrediction}>{p.description}</Text>
                          </View>
                        </View>
                      </Card>
                    ))}

                    <Card variant="elevated" style={styles.modelCard}>
                      <Ionicons name="information-circle" size={18} color={colors.primary} />
                      <Text style={styles.modelTitle}>{t('ai.screens.digitalTwin.modelTitle')}</Text>
                      <Text style={styles.modelDesc}>{t('ai.screens.digitalTwin.modelDesc')}</Text>
                    </Card>
                  </>
                )}

                {tab === 'whatif' && (
                  <>
                    <Text style={styles.whatIfIntro}>{t('ai.screens.digitalTwin.whatIfIntro')}</Text>
                    {WHAT_IF_SCENARIOS.length === 0 && (
                      <Text style={styles.emptyStateText}>
                        {t('ai.screens.digitalTwin.whatIfEmpty')}
                      </Text>
                    )}
                    {WHAT_IF_SCENARIOS.map((s, i) => (
                      <Card key={i} variant="elevated" style={styles.whatIfCard}>
                        <View style={styles.whatIfHeader}>
                          <View style={[styles.whatIfIcon, { backgroundColor: s.color + '20' }]}>
                            <Ionicons name={s.icon as keyof typeof Ionicons.glyphMap} size={20} color={s.color} />
                          </View>
                          <Text style={styles.whatIfScenario}>{s.scenario}</Text>
                        </View>
                        <View style={styles.whatIfResults}>
                          <View style={[styles.whatIfResult, { backgroundColor: s.positive ? '#D5F5E3' : '#FDEDEC' }]}>
                            <Ionicons name={s.positive ? 'trending-up' : 'trending-down'} size={14} color={s.positive ? '#27AE60' : '#E74C3C'} />
                            <Text style={[styles.whatIfImpact, { color: s.positive ? '#27AE60' : '#E74C3C' }]}>{s.impact}</Text>
                          </View>
                          <Text style={styles.whatIfEffect}>{s.effect}</Text>
                        </View>
                        <Pressable accessibilityRole="button"
                          onPress={() => Alert.alert(t('ai.screens.digitalTwin.applyChangeBtn'), t('ai.screens.digitalTwin.applyChangeAlertMsg', { scenario: s.scenario, effect: s.effect }), [
                            { text: t('common.cancel'), style: 'cancel' },
                            { text: t('ai.screens.digitalTwin.addToGoalsBtn'), onPress: () => navigation.navigate('Finance') },
                          ])}
                          style={[styles.whatIfBtn, { backgroundColor: s.color }]}
                        >
                          <Text style={styles.whatIfBtnText}>{t('ai.screens.digitalTwin.applyChangeBtn')}</Text>
                        </Pressable>
                      </Card>
                    ))}

                    <Card variant="elevated" style={styles.customCard}>
                      <Text style={styles.customTitle}>{t('ai.screens.digitalTwin.customTitle')}</Text>
                      <Text style={styles.customDesc}>{t('ai.screens.digitalTwin.customDesc')}</Text>
                      <Pressable accessibilityRole="button"
                        onPress={() => Alert.alert(t('ai.screens.digitalTwin.customBtnText'), t('ai.screens.digitalTwin.askAiAnalyzeMsg'), [
                          { text: t('ai.screens.digitalTwin.laterBtn'), style: 'cancel' },
                          { text: t('ai.screens.digitalTwin.openAiAssistantBtn'), onPress: () => navigation.navigate('AIAssistant') },
                        ])}
                        style={styles.customBtn}
                      >
                        <Ionicons name="sparkles" size={18} color={colors.primary} />
                        <Text style={styles.customBtnText}>{t('ai.screens.digitalTwin.customBtnText')}</Text>
                      </Pressable>
                    </Card>
                  </>
                )}

                {tab === 'chat' && (
                  <View style={styles.chatPanel}>
                    {chatHistory.length === 0 && (
                      <View style={styles.chatEmpty}>
                        <Text style={styles.chatEmptyTitle}>{t('ai.screens.digitalTwin.chatEmptyTitle')}</Text>
                        <Text style={styles.chatEmptyDesc}>
                          {t('ai.screens.digitalTwin.chatEmptyDesc')}
                        </Text>
                        {[
                          t('ai.screens.digitalTwin.chatStarter1'),
                          t('ai.screens.digitalTwin.chatStarter2'),
                          t('ai.screens.digitalTwin.chatStarter3'),
                        ].map((q) => (
                          <Pressable accessibilityRole="button" key={q} style={styles.chatStarter} onPress={() => handleChatSend(q)}>
                            <Text style={styles.chatStarterText}>{q}</Text>
                            <Ionicons name="arrow-forward" size={14} color="#2D2D8F" />
                          </Pressable>
                        ))}
                      </View>
                    )}

                    {chatHistory.map((m, i) => (
                      <View
                        key={i}
                        style={[
                          styles.chatBubble,
                          m.role === 'user' ? styles.chatBubbleUser : styles.chatBubbleAI,
                        ]}
                      >
                        <Text style={m.role === 'user' ? styles.chatBubbleUserText : styles.chatBubbleAIText}>
                          {m.content}
                        </Text>
                      </View>
                    ))}

                    {chatLoading && (
                      <View style={[styles.chatBubble, styles.chatBubbleAI]}>
                        <ActivityIndicator size="small" color="#2D2D8F" />
                      </View>
                    )}

                    {chatSuggestions.length > 0 &&
                      !chatLoading &&
                      chatSuggestions.map((s) => (
                        <Pressable accessibilityRole="button" key={s} style={styles.chatSuggestion} onPress={() => handleChatSend(s)}>
                          <Text style={styles.chatSuggestionText}>{s}</Text>
                        </Pressable>
                      ))}
                  </View>
                )}
              </ScrollView>
            )}
          </CollapsibleHeader>

          {tab === 'chat' && (
            <View
              style={[
                styles.chatInputDock,
                { paddingBottom: tabBarInset },
              ]}
            >
              <ChatInputBar
                value={chatInput}
                onChangeText={setChatInput}
                onSend={() => handleChatSend()}
                onMicPressIn={voice.start}
                onMicPressOut={voice.stop}
                onMicCancel={voice.cancel}
                isListening={voice.isListening}
                partialTranscript={voice.partial}
                placeholder={t('ai.screens.digitalTwin.chatPlaceholder')}
                bottomPadding={8}
                accentColor="#2D2D8F"
              />
            </View>
          )}
        </KeyboardAvoidingView>
      </View>
    </SubscriptionGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 20, paddingBottom: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  back: { marginRight: 12 },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#fff' },
  headerSub: { fontSize: 12, color: 'rgba(255,255,255,0.6)', marginTop: 2 },
  scoreBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'rgba(255,255,255,0.3)' },
  scoreBadgeText: { fontSize: 16, fontWeight: '800', color: '#fff' },
  twinStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 16, padding: 16 },
  twinStat: { alignItems: 'center', gap: 4 },
  twinStatValue: { fontSize: 20, fontWeight: '800', color: '#fff' },
  twinStatLabel: { fontSize: 10, color: 'rgba(255,255,255,0.6)', textAlign: 'center' },
  tabs: { flexDirection: 'row', backgroundColor: colors.card, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabActive: { borderBottomWidth: 2.5, borderBottomColor: '#2D2D8F' },
  tabText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
  tabTextActive: { color: '#2D2D8F' },
  content: { padding: 16 },
  sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 20, marginBottom: 12 },
  emptyStateText: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', paddingVertical: 16, lineHeight: 19 },
  quickAskRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16, alignItems: 'center' },
  quickAskLabel: { fontSize: 12, color: colors.textSecondary, fontWeight: '600' },
  quickAskChip: { backgroundColor: '#EEEEF8', borderRadius: 20, paddingVertical: 6, paddingHorizontal: 12 },
  quickAskChipText: { fontSize: 12, color: '#2D2D8F', fontWeight: '600' },
  radarCard: { borderRadius: 16, alignItems: 'center', padding: 16, marginBottom: 4 },
  radarLegend: { flexDirection: 'row', gap: 20, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { fontSize: 12, color: colors.textSecondary },
  dimCard: { marginBottom: 8, borderRadius: 12 },
  dimRow: { flexDirection: 'row', alignItems: 'center' },
  dimIcon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  dimHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  dimLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  dimScores: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dimCurrent: { fontSize: 14, fontWeight: '700', color: colors.textSecondary },
  dimPredicted: { fontSize: 14, fontWeight: '800' },
  patternCard: { marginBottom: 8, borderRadius: 12 },
  patternRow: { flexDirection: 'row', alignItems: 'center' },
  patternIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  patternTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 2 },
  patternDetail: { fontSize: 12, color: colors.textSecondary },
  predictHero: { borderRadius: 16, backgroundColor: '#0D0D2B' },
  predictHeroTitle: { fontSize: 18, fontWeight: '800', color: '#fff', marginBottom: 8 },
  predictHeroDesc: { fontSize: 13, color: 'rgba(255,255,255,0.7)', lineHeight: 20, marginBottom: 16 },
  predictScoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  predictScore: { alignItems: 'center' },
  predictScoreLabel: { fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: '700', letterSpacing: 1, marginBottom: 4 },
  predictScoreValue: { fontSize: 40, fontWeight: '800', color: '#fff' },
  predictArrow: { opacity: 0.6 },
  predCard: { marginBottom: 10, borderRadius: 14 },
  predRow: { flexDirection: 'row', alignItems: 'flex-start' },
  predIcon: { width: 38, height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  predHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  predTimeframe: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5 },
  predTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginBottom: 2 },
  confidenceBadge: { borderRadius: 8, paddingVertical: 2, paddingHorizontal: 7 },
  confidenceText: { fontSize: 10, fontWeight: '700' },
  predPrediction: { fontSize: 13, color: colors.text, lineHeight: 19, marginBottom: 4 },
  modelCard: { borderRadius: 16, marginTop: 12, backgroundColor: '#EBF5FB' },
  modelTitle: { fontSize: 14, fontWeight: '700', color: colors.text, marginTop: 6, marginBottom: 6 },
  modelDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 20 },
  whatIfIntro: { fontSize: 14, color: colors.textSecondary, lineHeight: 21, marginBottom: 16 },
  whatIfCard: { marginBottom: 12, borderRadius: 16 },
  whatIfHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  whatIfIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  whatIfScenario: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  whatIfResults: { marginBottom: 14 },
  whatIfResult: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, marginBottom: 8, alignSelf: 'flex-start' },
  whatIfImpact: { fontSize: 14, fontWeight: '800' },
  whatIfEffect: { fontSize: 13, color: colors.textSecondary, lineHeight: 19 },
  whatIfBtn: { borderRadius: 10, paddingVertical: 8, alignItems: 'center' },
  whatIfBtnText: { fontSize: 13, fontWeight: '700', color: '#fff' },
  customCard: { borderRadius: 16, marginTop: 8 },
  customTitle: { fontSize: 15, fontWeight: '700', color: colors.text, marginBottom: 6 },
  customDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 20, marginBottom: 14 },
  customBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1.5, borderColor: colors.primary, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start' },
  customBtnText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  chatPanel: { flex: 1, minHeight: 420 },
  chatEmpty: { alignItems: 'center', paddingTop: 20, paddingBottom: 8 },
  chatEmptyTitle: { fontSize: 18, fontWeight: '800', color: colors.text, marginBottom: 6 },
  chatEmptyDesc: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', marginBottom: 20 },
  chatStarter: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#EEEEF8', borderRadius: 12, padding: 14, marginBottom: 8, width: '100%' },
  chatStarterText: { flex: 1, fontSize: 14, color: '#2D2D8F', fontWeight: '500' },
  chatBubble: { borderRadius: 16, padding: 12, marginBottom: 10, maxWidth: '85%' },
  chatBubbleUser: { backgroundColor: '#2D2D8F', alignSelf: 'flex-end' },
  chatBubbleAI: { backgroundColor: colors.card, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border },
  chatBubbleUserText: { fontSize: 14, color: '#fff', lineHeight: 20 },
  chatBubbleAIText: { fontSize: 14, color: colors.text, lineHeight: 20 },
  chatSuggestion: { backgroundColor: '#EEEEF8', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14, marginBottom: 6, alignSelf: 'flex-start' },
  chatSuggestionText: { fontSize: 13, color: '#2D2D8F', fontWeight: '500' },
  chatInputDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  chatInputRow: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background, gap: 10 },
  chatInput: { flex: 1, backgroundColor: colors.card, borderRadius: 22, paddingVertical: 10, paddingHorizontal: 16, fontSize: 14, color: colors.text, maxHeight: 100, borderWidth: 1, borderColor: colors.border },
  chatSendBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#2D2D8F', alignItems: 'center', justifyContent: 'center' },
});
