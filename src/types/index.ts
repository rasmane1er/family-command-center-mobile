// ===================== FAMILY & MEMBERS =====================

export type MemberRole = 'parent' | 'child' | 'guardian' | 'grandparent' | 'caregiver';
// Matches Prisma's MemberStatus enum exactly (account/membership lifecycle,
// not live presence — there's no "away/school/work/sleeping" data anywhere
// in the backend; a previous version of this type claimed there was, which
// silently broke every presence-color UI reading real synced member data).
export type MemberStatus = 'ACTIVE' | 'INACTIVE' | 'PENDING';

export interface MemberPermissions {
  viewFinance: boolean;
  manageFinance: boolean;
  viewTasks: boolean;
  manageTasks: boolean;
  viewCalendar: boolean;
  manageCalendar: boolean;
  viewHealth: boolean;
  manageHealth: boolean;
  viewDocuments: boolean;
  manageDocuments: boolean;
  viewFamily: boolean;
  manageFamily: boolean;
  viewOperations: boolean;
  manageOperations: boolean;
  approveRequests: boolean;
  viewAI: boolean;
  manageAI: boolean;
  switchProfiles: boolean;
  viewAllProfiles: boolean;
}

export interface FamilyMember {
  id: string;
  familyId: string;
  name: string;
  role: MemberRole;
  avatar?: string;
  avatarColor: string;
  dateOfBirth?: string;
  email?: string;
  phone?: string;
  status: MemberStatus;
  points: number;
  level: number;
  isAdmin: boolean;
  // Matches Prisma's flat FamilyMember columns exactly (also the source of
  // truth for the co-parenting shared-child view in connect.ts) — a previous
  // nested MedicalInfo shape here didn't match any backend field, so the
  // Childcare Manager Care Info form silently discarded every save.
  allergies?: string;
  medicalNotes?: string;
  medications?: string;
  bloodType?: string;
  conditions?: string;
  doctorName?: string;
  doctorPhone?: string;
  schoolName?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  createdAt: string;
  // Household model additions
  linkedUserId?: string | null;
  isLocalProfile: boolean;
  pin?: string;
  isPinProtected: boolean;
  permissions: MemberPermissions;
  inviteStatus?: 'none' | 'pending' | 'accepted';
  inviteToken?: string;
  loveLanguage?: string;
}

export function defaultPermissionsForRole(role: MemberRole): MemberPermissions {
  const full: MemberPermissions = {
    viewFinance: true, manageFinance: true, viewTasks: true, manageTasks: true,
    viewCalendar: true, manageCalendar: true, viewHealth: true, manageHealth: true,
    viewDocuments: true, manageDocuments: true, viewFamily: true, manageFamily: true,
    viewOperations: true, manageOperations: true, approveRequests: true,
    viewAI: true, manageAI: true, switchProfiles: true, viewAllProfiles: true,
  };
  const childPerms: MemberPermissions = {
    viewFinance: false, manageFinance: false, viewTasks: true, manageTasks: false,
    viewCalendar: true, manageCalendar: false, viewHealth: true, manageHealth: false,
    viewDocuments: false, manageDocuments: false, viewFamily: true, manageFamily: false,
    viewOperations: false, manageOperations: false, approveRequests: false,
    viewAI: true, manageAI: false, switchProfiles: false, viewAllProfiles: false,
  };
  const grandparentPerms: MemberPermissions = {
    viewFinance: false, manageFinance: false, viewTasks: true, manageTasks: false,
    viewCalendar: true, manageCalendar: false, viewHealth: true, manageHealth: false,
    viewDocuments: true, manageDocuments: false, viewFamily: true, manageFamily: false,
    viewOperations: false, manageOperations: false, approveRequests: false,
    viewAI: true, manageAI: false, switchProfiles: false, viewAllProfiles: false,
  };
  const caregiverPerms: MemberPermissions = {
    viewFinance: false, manageFinance: false, viewTasks: true, manageTasks: true,
    viewCalendar: true, manageCalendar: true, viewHealth: true, manageHealth: false,
    viewDocuments: false, manageDocuments: false, viewFamily: true, manageFamily: false,
    viewOperations: true, manageOperations: false, approveRequests: false,
    viewAI: false, manageAI: false, switchProfiles: false, viewAllProfiles: false,
  };
  switch (role) {
    case 'parent': case 'guardian': return full;
    case 'child': return childPerms;
    case 'grandparent': return grandparentPerms;
    case 'caregiver': return caregiverPerms;
    default: return childPerms;
  }
}

export interface Family {
  id: string;
  name: string;
  motto?: string;
  streetAddress?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  timezone: string;
  currency: string;
  militaryMode: boolean;
  premiumTier: 'free' | 'premium' | 'pro' | 'enterprise';
  createdAt: string;
  homeType?: string;
  squareFootage?: number;
  bedrooms?: number;
  ownsHome?: boolean;
  // Short 6-char alphanumeric code parents share with children to join.
  // Assigned by the backend on family creation; may be absent on older families.
  inviteCode?: string;
  // Deliberately no `healthScore` field — a family's health score is
  // always computed live via useFinancialHealth.ts (financial/tasks/goals/
  // wellness) or useHealthStore data, never stored/seeded here. A stored
  // field here would just go stale immediately, as the old one did.
}

// ===================== TASKS & EVENTS =====================

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'overdue' | 'pending_approval';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Task {
  id: string;
  familyId: string;
  title: string;
  description?: string;
  assignedTo?: string[];
  dueDate?: string;
  dueTime?: string;
  priority: TaskPriority;
  status: TaskStatus;
  category: string;
  recurrence: RecurrenceType;
  points: number;
  // completedAt/completedBy always mean "fully done and points awarded" —
  // for a requiresApproval task that only happens once a parent approves,
  // not when the kid submits it. Keeping this meaning fixed everywhere
  // (instead of letting it mean "submitted" sometimes) is what makes it
  // safe for other screens to keep reading these two fields unchanged.
  completedAt?: string;
  completedBy?: string;
  createdAt: string;
  createdBy: string;

  // Approval workflow — opt-in per task (default false/undefined preserves
  // the original instant-complete behavior everywhere this isn't set).
  requiresApproval?: boolean;
  submittedAt?: string;
  submittedBy?: string;
  completionPhotoUrl?: string;
  rejectionNote?: string;

  // Links an auto-generated PCS checklist task back to its PCSMove record —
  // more robust than matching on description text, and supports tracking
  // more than one move (current + past) without the checklists colliding.
  pcsMoveId?: string;

  // Links a task auto-generated by claiming a Family Marketplace listing
  // back to that listing — lets Marketplace show live status (pending /
  // awaiting approval / done) without keeping its own separate copy of
  // completion state that could drift out of sync with the real task.
  marketplaceListingId?: string;
}

// ===================== MILITARY FAMILY =====================

export type DeploymentType = 'deployment' | 'tdy' | 'training';

export interface Deployment {
  id: string;
  familyId: string;
  memberId: string; // the service member
  type: DeploymentType;
  location: string;
  startDate: string;
  endDate?: string; // unknown/open-ended deployments have no end date yet
  rrDate?: string; // optional R&R / leave date during the deployment
  notes?: string;
  createdAt: string;
}

export interface PCSMove {
  id: string;
  familyId: string;
  fromLocation: string;
  toLocation: string;
  moveDate: string;
  notes?: string;
  createdAt: string;
}

export interface ChainOfCommandContact {
  id: string;
  name: string;
  role: string;
  phone?: string;
  email?: string;
}

export interface FamilyReadiness {
  familyId: string;
  serviceMemberId?: string;
  branch?: string;
  rank?: string;
  unit?: string;
  dutyStation?: string;
  deersId?: string;
  tricareRegion?: string;
  contacts: ChainOfCommandContact[];
  updatedAt: string;
}

export interface CalendarEvent {
  id: string;
  familyId: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  allDay: boolean;
  location?: string;
  attendees: string[];
  color: string;
  category: string;
  recurrence: RecurrenceType;
  reminder?: number;
  createdAt: string;
  createdBy: string;
  // Set only on computed, never-persisted entries merged in at render time
  // (e.g. a bill/task/school due date shown on the calendar) — real events
  // created through addEvent never set these.
  isVirtual?: boolean;
  sourceRoute?: string;
}

// ===================== FINANCE =====================

export type TransactionType = 'income' | 'expense' | 'transfer' | 'investment';
export type BillStatus = 'upcoming' | 'due_soon' | 'overdue' | 'paid';
export type AccountType = 'checking' | 'savings' | 'investment' | 'credit' | 'cash';

export interface Transaction {
  id: string;
  familyId: string;
  amount: number;
  type: TransactionType;
  category: string;
  subcategory?: string;
  description: string;
  date: string;
  accountId?: string;
  memberId?: string;
  isRecurring: boolean;
  receipt?: string;
  tags?: string[];
  createdAt: string;
}

export interface Budget {
  id: string;
  familyId: string;
  category: string;
  monthlyLimit: number;
  // Server-computed for the requested month from real Plaid + ledger
  // activity (see GET /finance/budgets) — never client-written, never
  // persisted as a stored field on the backend.
  spent: number;
  month: string;
  color: string;
  icon: string;
  // Plaid personal_finance_category.primary values rolling into this budget.
  plaidCategories?: string[];
  source?: 'manual' | 'plaid_detected';
  sourcePlaidCategory?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Bill {
  id: string;
  familyId: string;
  name: string;
  amount: number;
  dueDate: string;
  category: string;
  status: BillStatus;
  isAutoPay: boolean;
  isRecurring: boolean;
  recurrence: RecurrenceType;
  accountId?: string;
  plaidAccountId?: string;
  notes?: string;
  icon?: string;
  source?: 'manual' | 'plaid_detected';
  sourceMerchantKey?: string;
  lastPaidAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Subscription {
  id: string;
  familyId: string;
  name: string;
  amount: number;
  billingCycle: 'monthly' | 'annual' | 'quarterly';
  nextBillingDate: string;
  category: string;
  isActive: boolean;
  sharedMembers: string[];
  notes?: string;
  icon?: string;
  color?: string;
  source?: 'manual' | 'plaid_detected';
  sourceMerchantKey?: string;
  plaidAccountId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface FinancialAccount {
  id: string;
  familyId: string;
  name: string;
  type: AccountType;
  // Derived from openingBalance + cleared/reconciled AccountTransaction rows
  // — recomputed server-side on every ledger mutation, never client-set.
  balance: number;
  institution?: string;
  lastUpdated: string;
  isShared: boolean;
  openingBalance: number;
  openingBalanceDate: string;
  lastVerifiedBalance?: number;
  lastVerifiedAt?: string;
}

export type AccountTransactionType = 'INCOME' | 'EXPENSE' | 'ADJUSTMENT';
export type AccountTransactionStatus = 'PENDING' | 'CLEARED' | 'SKIPPED' | 'RECONCILED';
export type RecurringFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'YEARLY';

export interface AccountTransaction {
  id: string;
  accountId: string;
  familyId: string;
  type: AccountTransactionType;
  amount: number;
  date: string;
  status: AccountTransactionStatus;
  category?: string;
  merchant?: string;
  notes?: string;
  recurringRuleId?: string;
  transferGroupId?: string;
  createdByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringAccountTransaction {
  id: string;
  accountId: string;
  familyId: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  category?: string;
  isActive: boolean;
}

export interface BalanceAdjustment {
  id: string;
  accountId: string;
  familyId: string;
  previousCalculatedBalance: number;
  enteredActualBalance: number;
  adjustmentAmount: number;
  reason?: string;
  createdAt: string;
}

export interface FinancialGoal {
  id: string;
  familyId: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  deadline?: string;
  category: string;
  color: string;
  icon: string;
  notes?: string;
  isCompleted: boolean;
  linkedAccountId?: string;
  createdAt: string;
  updatedAt?: string;
}

// ===================== ASSETS & VEHICLES =====================

export interface Asset {
  id: string;
  familyId: string;
  name: string;
  category: string;
  value: number;
  purchaseDate?: string;
  purchasePrice?: number;
  location?: string;
  serialNumber?: string;
  warrantyExpiry?: string;
  notes?: string;
  images?: string[];
  createdAt: string;
}

export interface Vehicle {
  id: string;
  familyId: string;
  make: string;
  model: string;
  year: number;
  color?: string;
  licensePlate?: string;
  vin?: string;
  mileage?: number;
  fuelType?: string;
  insuranceExpiry?: string;
  registrationExpiry?: string;
  lastService?: string;
  nextService?: string;
  lastServiceMileage?: number;
  primaryDriver?: string;
  notes?: string;
  image?: string;
}

// ===================== HOME OPERATIONS =====================

export interface PantryItem {
  id: string;
  familyId: string;
  name: string;
  brand?: string;
  category: string;
  quantity: number;
  unit: string;
  expiryDate?: string;
  barcode?: string;
  location?: string;
  minQuantity?: number;
  notes?: string;
  icon?: string;
  // R2 key or external product-image URL — see useSignedImageUri for how
  // this gets resolved to something actually displayable.
  imageUrl?: string;
  updatedAt: string;
}

export interface ShoppingItem {
  id: string;
  listId: string;
  name: string;
  quantity: number;
  unit?: string;
  category?: string;
  estimatedPrice?: number;
  isChecked: boolean;
  addedBy: string;
}

export interface ShoppingList {
  id: string;
  familyId: string;
  name: string;
  items: ShoppingItem[];
  store?: string;
  totalBudget?: number;
  estimatedTotal?: number;
  isCompleted: boolean;
  createdAt: string;
  createdBy: string;
}

export interface MealPlan {
  id: string;
  familyId: string;
  weekStart: string;
  meals: {
    [day: string]: {
      breakfast?: Meal;
      lunch?: Meal;
      dinner?: Meal;
      snack?: Meal;
    };
  };
}

export interface Meal {
  id: string;
  name: string;
  servings: number;
  prepTime?: number;
  calories?: number;
  ingredients?: string[];
  recipe?: string;
  tags?: string[];
}

// ===================== DOCUMENTS =====================

export type DocumentCategory =
  | 'identity'
  | 'medical'
  | 'financial'
  | 'insurance'
  | 'legal'
  | 'education'
  | 'vehicle'
  | 'home'
  | 'military'
  | 'other';

export interface Document {
  id: string;
  familyId: string;
  memberId?: string;
  title: string;
  category: DocumentCategory;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
  expiryDate?: string;
  issuedDate?: string;
  issuer?: string;
  notes?: string;
  tags?: string[];
  isShared: boolean;
  isSensitive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ===================== MEDICAL =====================

export interface Medication {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  prescribedBy?: string;
  refillDate?: string;
}

// ===================== CHILDCARE =====================

export type CaregiverType = 'babysitter' | 'nanny' | 'daycare' | 'relative' | 'au_pair' | 'other';

// Only meaningful for type === 'daycare' — a recurring weekly
// enrollment/tuition relationship, distinct from the one-off hourly
// Booking model every other caregiver type uses.
export interface DaycareEnrollment {
  weeklySchedule: string[]; // e.g. ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
  startTime: string;
  endTime: string;
  monthlyTuition: number;
  enrolledSince: string; // ISO date
}

export interface Caregiver {
  id: string;
  familyId: string;
  name: string;
  type: CaregiverType;
  phone?: string;
  email?: string;
  hourlyRate?: number;
  rating: number; // 1-5
  certifications: string[];
  notes?: string;
  avatarColor: string;
  isPreferred: boolean;
  totalHoursWorked: number;
  totalPaid: number;
  enrollment?: DaycareEnrollment;
}

export interface Booking {
  id: string;
  familyId: string;
  caregiverId: string;
  // Which kids this booking covers — links to real FamilyMember ids
  // (role: 'child') rather than treating "the kids" as one undifferentiated
  // concept. Optional so existing/legacy bookings without it still work.
  childIds?: string[];
  date: string; // YYYY-MM-DD
  startTime: string; // "6:00 PM"
  endTime: string; // "10:00 PM"
  hoursWorked: number;
  amountPaid?: number;
  notes?: string;
  status: 'upcoming' | 'completed' | 'cancelled';
  // Set once completeBooking() creates the matching Finance Bill, so
  // payment history stays a single source of truth instead of a second
  // copy living only in this store.
  billId?: string;
  // Set once addBooking() creates the matching family CalendarEvent, so it
  // can be cleaned up if the booking is cancelled.
  eventId?: string;
}

// ===================== GOALS & REWARDS =====================

export type GoalCategory =
  | 'savings'
  | 'health'
  | 'education'
  | 'travel'
  | 'home'
  | 'career'
  | 'family'
  | 'fitness'
  | 'other';

export interface Goal {
  id: string;
  familyId: string;
  memberId?: string;
  title: string;
  description?: string;
  category: GoalCategory;
  targetDate?: string;
  milestones: Milestone[];
  isCompleted: boolean;
  completedAt?: string;
  color: string;
  icon: string;
  createdAt: string;
}

export interface Milestone {
  id: string;
  title: string;
  isCompleted: boolean;
  completedAt?: string;
  points: number;
}

export interface Reward {
  id: string;
  familyId: string;
  memberId: string;
  title: string;
  description?: string;
  pointsCost: number;
  category: string;
  isRedeemed: boolean;
  redeemedAt?: string;
  expiryDate?: string;
  icon?: string;
  color?: string;
}

// A family's editable catalog of redeemable rewards (the Rewards Center
// "Store" tab) — distinct from Reward above, which is a redemption record.
export interface RewardCatalogItem {
  id: string;
  familyId: string;
  name: string;
  description?: string;
  cost: number;
  /** Extra screen time added to the child's phone when redeemed. */
  screenMinutes?: number;
  icon?: string;
  color?: string;
}

// Family Connect — household-to-household trusted connections. This is
// deliberately separate from FamilyMember: a grandparent with several kids
// who each run their own household doesn't join any of those households as
// a member; their own household connects to each as a peer. See design
// notes on HouseholdConnection in the API's schema.prisma.
export type ConnectionStatus = 'PENDING' | 'ACCEPTED' | 'LIMITED' | 'DECLINED' | 'REMOVED' | 'BLOCKED';
export type ConnectionRelationshipType = 'RELATIVE' | 'FRIEND' | 'NEIGHBOR' | 'SCHOOL' | 'MILITARY' | 'CHURCH' | 'SPORTS' | 'OTHER';

export interface HouseholdConnection {
  id: string;
  requesterFamilyId: string;
  recipientFamilyId: string;
  status: ConnectionStatus;
  relationshipType: ConnectionRelationshipType;
  initiatedByUserId: string;
  acceptedByUserId?: string;
  message?: string;
  createdAt: string;
  acceptedAt?: string;
  removedAt?: string;
  requesterFamily?: { id: string; name: string };
  recipientFamily?: { id: string; name: string };
}

// Family Connect Phase 2 — the private feed. Every post has an explicit
// audience; there is no "public" option (see PostAudienceType).
export type PostType = 'UPDATE' | 'ANNOUNCEMENT' | 'PHOTO' | 'QUESTION' | 'POLL' | 'CELEBRATION' | 'REQUEST' | 'RECOMMENDATION';
export type PostAudienceType = 'CONNECTED_HOUSEHOLDS' | 'SELECTED_HOUSEHOLDS';

export interface ConnectPost {
  id: string;
  familyId: string;
  authorMemberId: string;
  type: PostType;
  text?: string;
  mediaKeys: string[];
  audienceType: PostAudienceType;
  audienceFamilyIds: string[];
  commentsEnabled: boolean;
  createdAt: string;
  editedAt?: string;
  family?: { id: string; name: string };
  _count?: { comments: number; reactions: number };
}

export interface PostComment {
  id: string;
  postId: string;
  familyId: string;
  authorMemberId: string;
  text: string;
  createdAt: string;
  // Resolved server-side (the author may belong to any connected household,
  // not just the viewer's own — the client has no local record to name
  // them from otherwise). Null only if the member has since been deleted.
  authorName?: string | null;
  authorFamilyName?: string | null;
}

export interface PostReaction {
  id: string;
  postId: string;
  familyId: string;
  authorMemberId: string;
  type: string;
  createdAt: string;
}

// Co-parenting shared-child access — see design notes on CoParentAccess in
// the API's schema.prisma. The child stays a FamilyMember of exactly one
// household (ownerFamilyId); this grant gives a second household
// (holderFamilyId) read/write access to that child's shared fields.
export type CoParentPermission = 'VIEW' | 'EDIT';
export type CoParentGrantStatus = 'PENDING' | 'ACTIVE' | 'REVOKED' | 'DECLINED';

export interface CoParentAccessGrant {
  id: string;
  childMemberId: string;
  ownerFamilyId: string;
  holderFamilyId: string;
  permission: CoParentPermission;
  status: CoParentGrantStatus;
  initiatedByUserId: string;
  createdAt: string;
  respondedAt?: string;
  revokedAt?: string;
  ownerFamily?: { id: string; name: string };
  holderFamily?: { id: string; name: string };
}

export interface SharedChildFields {
  id: string;
  name: string;
  avatar?: string;
  avatarColor: string;
  dateOfBirth?: string;
  allergies?: string;
  medicalNotes?: string;
  medications?: string;
  schoolName?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  points: number;
  unlockedAt?: string;
  isUnlocked: boolean;
  category: string;
}

// ===================== AI =====================

export type MessageRole = 'user' | 'assistant' | 'system';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  timestamp: string;
  isLoading?: boolean;
  suggestions?: string[];
  pendingAction?: { type: string; payload: Record<string, unknown> };
  // Changes the assistant made on the server for this reply; each can be undone.
  actions?: { id: string; summary: string }[];
}

export interface AIInsight {
  id: string;
  familyId: string;
  type: 'financial' | 'health' | 'task' | 'goal' | 'alert' | 'tip';
  title: string;
  summary: string;
  priority: 'low' | 'medium' | 'high';
  actionLabel?: string;
  actionRoute?: string;
  isRead: boolean;
  createdAt: string;
}

// ===================== NAVIGATION =====================

export type OnboardingStep =
  | 'splash'
  | 'welcome'
  | 'family_setup'
  | 'member_setup'
  | 'home_setup'
  | 'vehicle_setup'
  | 'financial_setup'
  | 'goals_setup'
  | 'complete';

// ===================== AI MEMORY ENGINE =====================

export type MemoryType = 'preference' | 'habit' | 'milestone' | 'insight' | 'conflict' | 'health';

export interface FamilyMemory {
  id: string;
  familyId: string;
  memberId?: string;
  type: MemoryType;
  title: string;
  content: string;
  tags: string[];
  isPinned: boolean;
  sentiment: 'positive' | 'neutral' | 'negative';
  createdAt: string;
  lastAccessed: string;
}

// ===================== LEGACY VAULT =====================

export type LegacyItemType = 'story' | 'photo' | 'letter' | 'video' | 'document' | 'milestone' | 'tradition' | 'recipe';

export interface LegacyItem {
  id: string;
  familyId: string;
  memberId?: string;
  type: LegacyItemType;
  title: string;
  content: string;
  date?: string;
  tags: string[];
  isPrivate: boolean;
  isFeatured: boolean;
  reactions: { memberId: string; emoji: string }[];
  createdAt: string;
}

// ===================== HEALTH HUB =====================

export type HealthMetricType = 'weight' | 'steps' | 'sleep' | 'water' | 'mood' | 'exercise' | 'bp' | 'glucose';

export interface HealthRecord {
  id: string;
  familyId: string;
  memberId: string;
  metric: HealthMetricType;
  value: number;
  unit: string;
  notes?: string;
  date: string;
}

export interface HealthGoal {
  id: string;
  memberId: string;
  metric: HealthMetricType;
  target: number;
  unit: string;
  current: number;
  deadline?: string;
}

export interface HealthAppointment {
  id: string;
  memberId: string;
  type: string;
  date: string;
  doctor?: string;
  icon: string;
  color: string;
}

// ===================== AUTOMATION ENGINE =====================

export type TriggerType = 'time' | 'location' | 'event' | 'condition' | 'manual';
export type ActionType = 'notify' | 'task' | 'message' | 'device' | 'reminder';

export interface AutomationRule {
  id: string;
  familyId: string;
  name: string;
  description: string;
  isActive: boolean;
  trigger: { type: TriggerType; value: string; condition?: string };
  action: { type: ActionType; value: string; target?: string };
  runCount: number;
  lastRun?: string;
  icon: string;
  color: string;
}

// ===================== FAMILY MARKETPLACE =====================

export type ListingCategory = 'chores' | 'skills' | 'items' | 'favors' | 'lessons';

export interface MarketplaceListing {
  id: string;
  familyId: string;
  createdBy: string;
  title: string;
  description: string;
  category: ListingCategory;
  pointsValue: number;
  isAvailable: boolean;
  claimedBy?: string;
  // Set when claimed — links to the real Task created so completion goes
  // through the same photo-proof + parent-approval flow as any other
  // household task. Whether the listing is in-progress, awaiting approval,
  // or done is read live off this task's own status rather than a second
  // copy of that state living here (nothing to drift out of sync).
  taskId?: string;
  icon: string;
  tags: string[];
  createdAt: string;
}

// ===================== CONFLICT RESOLVER =====================

export type ConflictStatus = 'open' | 'in_mediation' | 'resolved' | 'escalated';

export interface ConflictRecord {
  id: string;
  familyId: string;
  title: string;
  description: string;
  partiesInvolved: string[];
  status: ConflictStatus;
  aiSuggestion?: string;
  resolution?: string;
  resolvedAt?: string;
  createdAt: string;
  severity: 'low' | 'medium' | 'high';
}

// ===================== TIME ECONOMY =====================

export type TimeBlockCategory = 'work' | 'family' | 'self-care' | 'chores' | 'sleep' | 'leisure' | 'school' | 'fitness';

export interface TimeBlock {
  id: string;
  familyId: string;
  memberId: string;
  category: TimeBlockCategory;
  title: string;
  startTime: string;
  endTime: string;
  date: string;
  isRecurring: boolean;
  color: string;
  points?: number;
}

// ===================== WEALTH BUILDER =====================

export type WealthCategory = 'stocks' | 'bonds' | 'real_estate' | 'crypto' | 'savings' | 'retirement' | 'business' | 'other';

export interface WealthEntry {
  id: string;
  familyId: string;
  name: string;
  category: WealthCategory;
  currentValue: number;
  costBasis: number;
  percentAllocation: number;
  annualReturn?: number;
  institution?: string;
  lastUpdated: string;
  notes?: string;
}

export interface WealthProjection {
  year: number;
  netWorth: number;
  contributions: number;
  returns: number;
}

// ===================== SMART HOME =====================

export type DeviceType = 'light' | 'thermostat' | 'lock' | 'camera' | 'speaker' | 'appliance' | 'sensor' | 'hub';

export interface SmartDevice {
  id: string;
  familyId: string;
  name: string;
  type: DeviceType;
  room: string;
  isOnline: boolean;
  isOn?: boolean;
  value?: number;
  unit?: string;
  battery?: number;
  brand?: string;
  lastSeen: string;
}

// ===================== REPUTATION SCORE =====================

export interface ReputationScore {
  memberId: string;
  overall: number;
  helpfulness: number;
  taskCompletion: number;
  teamwork: number;
  reliability: number;
  kindness: number;
  trend: 'up' | 'down' | 'stable';
  weeklyPoints: number;
}

// ===================== APP STATE =====================

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  notifications: boolean;
  // The per-topic switches in Settings. Missing means on.
  notificationPrefs?: Record<string, boolean>;
  biometricLock: boolean;
  hideBalances: boolean;
  autoLock: boolean;
  currency: string;
  language: string;
  militaryMode: boolean;
  weekStartsOn: 0 | 1 | 6;
  displayName?: string;
  subscriptionTier?: string;
  // True when RevenueCat reports two paid entitlements active at once —
  // shouldn't happen (Premium/Family Pro should be mutually exclusive) but
  // the store products aren't grouped that way yet, so an "upgrade" adds a
  // second subscription instead of replacing the first. See
  // src/services/purchaseService.ts hasOverlappingEntitlements().
  hasOverlappingSubscriptions?: boolean;
  // Billing period backing the current paid tier ('free' has none). Lets the
  // Settings tier cards offer "Switch to Yearly" on the customer's *own*
  // current tier, not just tiers they don't have — see
  // src/services/purchaseService.ts activePeriodForTier().
  subscriptionPeriod?: 'monthly' | 'annual' | null;
  // Device-local only (never synced) — when set, this physical device is
  // pinned to a single family member's profile and the profile switcher is
  // hidden, so e.g. a child can't switch into a parent's profile on their
  // own phone. See src/screens/family/ProfileSwitcherScreen.tsx.
  deviceLockedMemberId?: string | null;
}

// ===================== GUARDIAN / PARENTAL CONTROL =====================

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface ScheduledDowntime {
  id: string;
  label?: string;
  startTime: string;  // "HH:MM"
  endTime: string;    // "HH:MM"
  days: DayOfWeek[];
  isActive: boolean;
}

export interface ScreenTimeRule {
  id: string;
  familyId: string;
  memberId: string;
  label: string;
  dailyLimitMinutes: number;
  blockedApps: string[];
  allowedApps: string[];
  scheduledDowntime: ScheduledDowntime[];
  isActive: boolean;
  createdAt: string;
  /** 'mon'..'sun' limits that replace the everyday one. */
  weekdayLimits?: Partial<Record<DayOfWeek, number>>;
  /** Daily allowance for single apps (Android). */
  appLimits?: { packageName: string; label: string; minutes: number }[];
  approveNewApps?: boolean;
}

export type ChildDeviceStatus = 'online' | 'offline' | 'restricted' | 'school_mode' | 'bedtime';

export interface ChildDevice {
  id: string;
  familyId: string;
  memberId: string;
  deviceName: string;
  platform: 'ios' | 'android';
  status: ChildDeviceStatus;
  batteryLevel: number;
  lastSeen: string;
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  address?: string | null;
  location?: { lat: number; lng: number; accuracy?: number; address?: string; timestamp?: string } | null;
  locationAt?: string | null;
  appVersion?: string | null;
  osVersion?: string | null;
  pairingCode?: string | null;
  isPaired: boolean;
  fcmToken?: string | null;
  createdAt: string;
  // Single source of truth for guardian-set control state
  controlMode: 'normal' | 'locked' | 'school' | 'bedtime';
  webFilterEnabled: boolean;
  // As the child phone reports it; missing on phones with an older app.
  webFilterState?: 'off' | 'active' | 'stopped' | 'private_dns' | null;
  webBlockedSites?: string[];
  webAllowedSites?: string[];
  blockedApps: string[] | null;
}

export type GeofenceAction = 'alert' | 'lock' | 'notify' | 'alert_entry' | 'alert_exit' | 'alert_both';

export interface GeofenceZone {
  id: string;
  familyId: string;
  name: string;
  lat: number;
  lng: number;
  radius: number;
  action: GeofenceAction;
  icon: string;
  color: string;
  isActive: boolean;
  linkedMembers: string[];
  createdAt: string;
}

export interface AppUsageEntry {
  id: string;
  deviceId: string;
  familyId: string;
  appName: string;
  packageName: string;
  usageMinutes: number;
  date: string;
  createdAt: string;
}

export interface SOSAlert {
  id: string;
  familyId: string;
  memberId: string;
  deviceId: string;
  lat?: number | null;
  lng?: number | null;
  address?: string | null;
  location?: { lat: number; lng: number; address?: string } | null;
  message?: string | null;
  isResolved: boolean;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
  createdAt: string;
}

export interface ParentApprovalRequest {
  id: string;
  familyId: string;
  memberId: string;
  type: string;
  title: string;
  description: string;
  status: 'pending' | 'approved' | 'denied';
  respondedAt?: string | null;
  respondedBy?: string | null;
  createdAt: string;
}

export interface GuardianCommand {
  id: string;
  familyId: string;
  deviceId: string;
  type: string;
  payload?: Record<string, unknown> | null;
  sentAt: string;
  executedAt?: string | null;
  // 'unconfirmed' is local to the parent app: it stopped waiting for the
  // child's answer, though the command is still queued server-side.
  status: 'pending' | 'executed' | 'failed' | 'expired' | 'unconfirmed';
}

export interface FamilyHealthScore {
  overall: number;
  financial: number;
  tasks: number;
  goals: number;
  health: number;
  communication: number;
  lastCalculated: string;
}

export interface PlaidTransaction {
  id: string;
  plaidTransactionId: string;
  plaidAccountId: string;
  amount: number;
  date: string;
  name: string;
  merchantName: string | null;
  category: string;
  pending: boolean;
  currencyCode: string;
}

export interface PlaidAccount {
  plaidAccountId: string;
  name: string;
  officialName: string | null;
  balance: number;
  accountType: 'checking' | 'savings' | 'credit' | 'investment' | string;
  currency: string;
  mask: string | null;
}

// ===================== DEBT MANAGEMENT =====================

export type DebtType = 'credit_card' | 'personal_loan' | 'mortgage' | 'student_loan' | 'auto_loan' | 'medical' | 'other';
export type PayoffStrategy = 'avalanche' | 'snowball';

export interface Debt {
  id: string;
  familyId: string;
  name: string;
  type: DebtType;
  balance: number;
  originalBalance: number;
  interestRate: number;       // APR as decimal e.g. 0.2199 for 21.99%
  minimumPayment: number;
  dueDate: number;            // day of month 1-31
  plaidAccountId?: string;
  plaidItemId?: string;
  lastPaymentDate?: string;   // YYYY-MM-DD
  lastPaymentAmount?: number;
  isAutoPay: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayoffPlanMonth {
  month: string;              // "2026-07"
  payment: number;
  principal: number;
  interest: number;
  remainingBalance: number;
}

export interface DebtPayoffPlan {
  debtId: string;
  debtName: string;
  strategy: PayoffStrategy;
  months: PayoffPlanMonth[];
  totalInterest: number;
  payoffDate: string;         // YYYY-MM
  monthsToPayoff: number;
}

export interface PayoffSummary {
  strategy: PayoffStrategy;
  totalMonths: number;
  payoffDate: string;
  totalInterestPaid: number;
  totalPaid: number;
  order: string[];            // debt names in payoff order
  monthlyBudget: number;
  plans: DebtPayoffPlan[];
}

export interface DetectedDebt {
  plaidAccountId: string;
  name: string;
  balance: number;
  mask: string | null;
  estimatedMinPayment: number;
  lastPaymentDate: string | null;
  lastPaymentAmount: number | null;
}

export interface PaymentDetection {
  plaidTransactionId: string;
  date: string;
  amount: number;
  name: string;
  merchantName: string | null;
}
