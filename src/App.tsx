import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import {
  LayoutDashboard,
  Users,
  Calendar,
  Heart,
  Activity,
  Thermometer,
  UserCheck,
  Palmtree,
  Bell,
  ArrowLeftRight,
  BarChart3,
  ShieldCheck,
  Settings,
  LogOut,
  Search,
  Plus,
  Check,
  X,
  AlertTriangle,
  Lock,
  Unlock,
  Clock,
  RefreshCw,
  Download,
  FileText,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  Filter,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  Info,
  Building2,
  Send,
  History,
  Menu,
  Sliders,
  Award,
  Briefcase,
  Scale,
  Database,
  Play,
  HelpCircle,
} from 'lucide-react';

// ============================================================================
// FIREBASE INITIALIZATION & REAL-TIME SYNC CONFIGURATION
// ============================================================================
declare const __firebase_config: string;
declare const __app_id: string;
declare const __initial_auth_token: string;

const firebaseConfig =
  typeof __firebase_config !== 'undefined'
    ? JSON.parse(__firebase_config)
    : {
        apiKey: 'demo-key',
        authDomain: 'demo.firebaseapp.com',
        projectId: 'schichtwerk-demo',
      };

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'schichtwerk-shared-v1';

// Shared Firestore path helper (strictly following /artifacts/{appId}/public/data/{collection})
// Uses unified `schichtwerk_state_v1` prefix / collection structure for cross-app Web + Mobile sync
const getSharedCol = (colName: string) =>
  collection(db, 'artifacts', appId, 'public', 'data', `schichtwerk_state_v1_${colName}`);
const getSharedDoc = (colName: string, docId: string) =>
  doc(db, 'artifacts', appId, 'public', 'data', `schichtwerk_state_v1_${colName}`, docId);

// ============================================================================
// TYPES & INTERFACES (Aligned with Schichtwerk_Lastenheft_v4.2_Adam_Marzouki)
// ============================================================================
type RoleKey =
  | 'stationsleitung'
  | 'stellv_stationsleitung'
  | 'pdl'
  | 'direktion'
  | 'personalabteilung'
  | 'personalrat'
  | 'datenschutz'
  | 'admin'
  | 'pflegefachperson';

type ShiftCode = 'F' | 'S' | 'N' | 'Frei' | 'U' | 'FB' | 'K';

interface RoleUser {
  id: string;
  role: RoleKey;
  roleLabel: string;
  name: string;
  title: string;
  station: string;
  badgeColor: string;
  description: string;
}

interface Qualification {
  name: string;
  validUntil: string;
  status: 'valid' | 'expiring' | 'expired';
}

interface Employee {
  id: string;
  persNr: string;
  name: string;
  role: string;
  station: string;
  fte: number; // e.g., 1.0, 0.75, 0.5
  weeklyHoursBase: number; // 38.5
  workDaysPerWeek: number; // 5
  sollHoursJan: number;
  istHoursJan: number;
  saldoHours: number;
  vacationTotal: number;
  vacationUsed: number;
  vacationPlanned: number;
  qualifications: Qualification[];
  restrictions: string[]; // Non-medical organizational restrictions only (M1-R03)
  shiftPreference: 'F' | 'S' | 'N' | 'Flexibel';
  frsScore: number; // Fatigue Risk Score 0-100 (M4)
  frsHistory: number[]; // Weekly FRS [KW50, KW51, KW52, KW01, KW02, KW03]
  frsFactors: {
    backwardsRotations: number;
    consecutiveNights: number;
    shortRecoveryAfterNight: number;
    cumulativeWorkload: number;
  };
  wishStats: {
    submitted: number;
    fulfilled: number;
    weight: number; // M3-R03 higher weight for lower historical fulfillment
  };
  confidentialCollabPref?: string; // M3-R07 strictly hidden from Admin, PDL, Direktion, HR, Datenschutz
  active: boolean;
}

interface ShiftAssignment {
  id: string; // e.g., "2027-01-13_emp-1"
  date: string; // YYYY-MM-DD
  month: '2027-01' | '2027-02';
  employeeId: string;
  station: string;
  code: ShiftCode;
  fixed: boolean; // M2-R03
  shortNotice: boolean; // M2-R08 < 72h change
  reason: string; // "Warum diese Zuweisung?"
  updatedBy: string;
  updatedAt: string;
}

interface PlanVersion {
  id: string;
  month: '2027-01' | '2027-02';
  version: string;
  status: 'Veröffentlicht' | 'Entwurf';
  qualityScore: number;
  coveragePct: number;
  hardViolations: number;
  wishFulfillmentPct: number;
  fairnessScore: number;
  avgFrs: number;
  maxFrs: number;
  scenarioName: string;
  publishedAt?: string;
  publishedBy?: string;
}

interface WishItem {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  type: 'Wunschfrei' | 'Schichtwunsch (F)' | 'Schichtwunsch (S)' | 'Schichtwunsch (N)';
  priority: 'Stark' | 'Normal';
  status: 'Offen' | 'Erfüllt' | 'Abgelehnt';
  rejectionReason?:
    | 'Mindestbesetzung'
    | 'Ruhezeitregel'
    | 'Gleiche Wünsche'
    | 'Qualifikationsmix'
    | 'Fairnessausgleich';
  createdAt: string;
  source: 'Web' | 'Mobile';
}

interface VacationRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  days: number;
  status: 'Offen' | 'Genehmigt' | 'Abgelehnt';
  rejectionReason?: string;
  createdAt: string;
  source: 'Web' | 'Mobile';
}

interface AbsenceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  category: 'Krankmeldung' | 'Kind krank' | 'Sonderabwesenheit'; // ZERO diagnosis stored (M5-R01)
  startDate: string;
  endDate: string;
  status: 'Gemeldet' | 'Bestätigt' | 'Beendet';
  reportedVia: 'Mobile App' | 'Telefon (stellv. erfasst)';
  reportedAt: string;
  affectedShifts: string[];
}

interface ReplacementCandidate {
  employeeId: string;
  name: string;
  qualification: string;
  score: number; // 0-100
  restHours: number;
  quarterAssignments: number;
  saldoHours: number;
  frsScore: number;
  wave: 1 | 2;
  requestStatus: 'Bereit' | 'Angefragt' | 'Zugesagt' | 'Abgelehnt';
  eligible: boolean;
  ineligibleReason?: string;
}

interface ReplacementCase {
  id: string;
  date: string;
  shiftCode: 'F' | 'S' | 'N';
  station: string;
  triggerReason: string;
  urgency: 'Kritisch (<24h)' | 'Hoch (<72h)' | 'Normal';
  status: 'Offen' | 'Anfragen aktiv' | 'Zusage vorliegend' | 'Besetzt';
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  candidates: ReplacementCandidate[];
  createdAt: string;
}

interface SwapRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  targetId: string;
  targetName: string;
  date: string;
  requesterShift: ShiftCode;
  targetShift: ShiftCode;
  ruleCheckPassed: boolean;
  ruleSummary: string;
  status: 'Wartet auf Partner' | 'Prüfung Leitung' | 'Genehmigt' | 'Abgelehnt';
  createdAt: string;
  source: 'Web' | 'Mobile';
}

interface NotificationItem {
  id: string;
  category: 'Planänderung' | 'Ersatz' | 'Urlaub' | 'Kritisch' | 'System';
  title: string;
  message: string;
  pushPreviewNeutral: string; // M8-R01 No names or health info in lockscreen preview
  targetRole: 'all' | 'leitung' | 'pdl';
  timestamp: string;
  read: boolean;
  readReceiptRequired: boolean;
  readConfirmedAt?: string;
  escalationLevel?: string;
}

interface RuleItem {
  id: string;
  code: string;
  category: 'Arbeitszeitgesetz' | 'Tarifvertrag / TVöD' | 'Qualifikation' | 'Fairness & Prävention';
  name: string;
  description: string;
  severity: 'Hart (Blockierend)' | 'Weich (Warnung)';
  parameterValue: string;
  active: boolean;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  module: string;
  action: string;
  details: string;
  hash: string;
}

interface StationSettings {
  id: string;
  rulesetVersion: string;
  rulesetStatus: 'Aktiv' | 'Entwurf' | 'PDL freigegeben' | 'Mitbestimmung erteilt';
  allowStrongWishes: boolean;
  strongWishQuota: number;
  allowShiftTimeWishes: boolean;
  allowCollabWishes: boolean;
  maxSimultaneousVacations: number;
  autoApproveValidSwaps: boolean; // M9-R02
  quietHoursEnabled: boolean; // M8 22:00 - 07:00
  retentionDaysAudit: number;
  retentionDaysHealthLogs: number;
}

// ============================================================================
// CONSTANTS & DEMO SEED DATA (Simulated Date: Mi, 13.01.2027, 07:42 Uhr)
// ============================================================================
const SIMULATED_NOW = 'Mi, 13.01.2027 · 07:42 Uhr';
const TODAY_ISO = '2027-01-13';

const DEMO_USERS: RoleUser[] = [
  {
    id: 'usr-sl',
    role: 'stationsleitung',
    roleLabel: 'Stationsleitung',
    name: 'Markus Weber',
    title: 'Stationsleitung · Station 4B Kardiologie',
    station: '4B Kardiologie',
    badgeColor: 'bg-teal-600',
    description: 'Vollzugriff Dienstplanung, Ersatz, Urlaub, Tausch, Team-Präferenzen & Fatigue.',
  },
  {
    id: 'usr-ssl',
    role: 'stellv_stationsleitung',
    roleLabel: 'Stellv. Stationsleitung',
    name: 'Selin Kaya',
    title: 'Stellv. Stationsleitung · Station 4B (i. V.)',
    station: '4B Kardiologie',
    badgeColor: 'bg-teal-700',
    description: 'Vertretungsrechte Station 4B – alle Freigaben werden als „i. V.“ protokolliert.',
  },
  {
    id: 'usr-pdl',
    role: 'pdl',
    roleLabel: 'Pflegedienstleitung',
    name: 'Dr. Claudia Hoffmann',
    title: 'Pflegedienstleitung · Bereich Innere & Chirurgie',
    station: 'Alle Stationen (4B, 3A, 5C, ITS)',
    badgeColor: 'bg-indigo-600',
    description: '4-Stationen-Überblick, Eskalationen, Regelwerk-Freigabe, Fatigue nur aggregiert (n ≥ 5).',
  },
  {
    id: 'usr-dir',
    role: 'direktion',
    roleLabel: 'Pflegedirektion',
    name: 'Thomas Schulte',
    title: 'Pflegedirektor · Klinikum Musterstadt',
    station: 'Klinikum Gesamt',
    badgeColor: 'bg-slate-800',
    description: 'Strategische Kennzahlen, Ausfall- & Stabilitätsberichte (strikt anonymisiert/aggregiert).',
  },
  {
    id: 'usr-hr',
    role: 'personalabteilung',
    roleLabel: 'Personalabteilung',
    name: 'Julia Neumann',
    title: 'HR Business Partner · Personalmanagement',
    station: 'Personalwesen',
    badgeColor: 'bg-sky-600',
    description: 'Verträge, VK-Anteile & Konten pflegen; Abwesenheiten nur Kategorie ohne Diagnose.',
  },
  {
    id: 'usr-br',
    role: 'personalrat',
    roleLabel: 'Personalvertretung',
    name: 'Gremium Personalrat',
    title: 'Betriebsrat / Personalvertretung',
    station: 'Mitbestimmung',
    badgeColor: 'bg-amber-600',
    description: 'Regelwerk-Prüfung, Mitbestimmungs-Freigabe, Fairness- & Belastungsberichte (aggregiert).',
  },
  {
    id: 'usr-dsb',
    role: 'datenschutz',
    roleLabel: 'Datenschutz',
    name: 'Dr. Elena Vogel',
    title: 'Datenschutzbeauftragte (DSB)',
    station: 'Compliance & DSGVO',
    badgeColor: 'bg-purple-700',
    description: 'Zugriffs- & Audit-Protokolle, Löschfristen, Auskunftsrecht – null Gesundheitsinhalte.',
  },
  {
    id: 'usr-adm',
    role: 'admin',
    roleLabel: 'Administration',
    name: 'Kai Brandt',
    title: 'System- & Regelwerksadministrator',
    station: 'IT / Plattform',
    badgeColor: 'bg-rose-700',
    description: 'Rollenmatrix, Regel-Entwürfe, Systemeinstellungen – KEIN Zugriff auf vertrauliche Wünsche.',
  },
  {
    id: 'usr-pfk',
    role: 'pflegefachperson',
    roleLabel: 'Pflegefachperson',
    name: 'Anna Becker',
    title: 'Pflegefachfrau · Station 4B (Self-Service)',
    station: '4B Kardiologie',
    badgeColor: 'bg-emerald-600',
    description: 'Eigener Dienstplan, Wunschfrei, Urlaub, Krankmeldung & Tausch (Web-Vorschau / Mobile).',
  },
];

const SHIFT_META: Record<
  ShiftCode,
  { label: string; short: string; time: string; hours: number; bg: string; text: string; border: string }
> = {
  F: {
    label: 'Frühdienst',
    short: 'F',
    time: '06:00–14:15',
    hours: 7.75,
    bg: 'bg-amber-100',
    text: 'text-amber-900',
    border: 'border-amber-300',
  },
  S: {
    label: 'Spätdienst',
    short: 'S',
    time: '13:45–22:00',
    hours: 7.75,
    bg: 'bg-indigo-100',
    text: 'text-indigo-900',
    border: 'border-indigo-300',
  },
  N: {
    label: 'Nachtdienst',
    short: 'N',
    time: '21:30–06:30',
    hours: 8.5,
    bg: 'bg-blue-900',
    text: 'text-white',
    border: 'border-blue-950',
  },
  Frei: {
    label: 'Frei / Ruhetag',
    short: '–',
    time: 'Frei',
    hours: 0,
    bg: 'bg-slate-50',
    text: 'text-slate-400',
    border: 'border-slate-200',
  },
  U: {
    label: 'Urlaub',
    short: 'U',
    time: 'Urlaub',
    hours: 7.7,
    bg: 'bg-emerald-100',
    text: 'text-emerald-900',
    border: 'border-emerald-300',
  },
  FB: {
    label: 'Fortbildung',
    short: 'FB',
    time: '08:00–16:00',
    hours: 7.7,
    bg: 'bg-cyan-100',
    text: 'text-cyan-900',
    border: 'border-cyan-300',
  },
  K: {
    label: 'Abwesend',
    short: 'K',
    time: 'Abwesend',
    hours: 0,
    bg: 'bg-rose-100',
    text: 'text-rose-900',
    border: 'border-rose-300',
  },
};

const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    persNr: '4B-101',
    name: 'Anna Becker',
    role: 'Pflegefachfrau · Praxisanleitung',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 164.5,
    saldoHours: 12.5,
    vacationTotal: 30,
    vacationUsed: 4,
    vacationPlanned: 10,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Praxisanleitung (300h)', validUntil: '2029-06-30', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-02-24', status: 'expiring' },
    ],
    restrictions: [],
    shiftPreference: 'F',
    frsScore: 34,
    frsHistory: [28, 31, 35, 30, 32, 34],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 34 },
    wishStats: { submitted: 8, fulfilled: 7, weight: 1.0 },
    confidentialCollabPref: 'Gerne gemeinsam mit Lea Wolf oder Jonas Schmitt im Frühdienst',
    active: true,
  },
  {
    id: 'emp-2',
    persNr: '4B-102',
    name: 'Markus Weber',
    role: 'Stationsleitung · Fachpflege Kardiologie',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 162.0,
    saldoHours: 8.0,
    vacationTotal: 30,
    vacationUsed: 2,
    vacationPlanned: 12,
    qualifications: [
      { name: 'Stationsleitungskurs', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Fachpflege Kardiologie', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-11-15', status: 'valid' },
    ],
    restrictions: ['Kein regulärer Nachtdienst (Leitungsdienst)'],
    shiftPreference: 'F',
    frsScore: 29,
    frsHistory: [25, 27, 26, 28, 30, 29],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 29 },
    wishStats: { submitted: 4, fulfilled: 4, weight: 0.9 },
    confidentialCollabPref: 'Keine Einschränkungen',
    active: true,
  },
  {
    id: 'emp-3',
    persNr: '4B-103',
    name: 'Selin Kaya',
    role: 'Stellv. Stationsleitung · Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 165.0,
    saldoHours: 14.2,
    vacationTotal: 30,
    vacationUsed: 5,
    vacationPlanned: 8,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Wundexperte ICW', validUntil: '2028-04-01', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'Flexibel',
    frsScore: 41,
    frsHistory: [32, 35, 38, 36, 39, 41],
    frsFactors: { backwardsRotations: 1, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 40 },
    wishStats: { submitted: 7, fulfilled: 6, weight: 1.05 },
    confidentialCollabPref: 'Bevorzugt ruhige Übergabe mit Markus Weber',
    active: true,
  },
  {
    id: 'emp-4',
    persNr: '4B-104',
    name: 'Jonas Schmitt',
    role: 'Pflegefachmann · Notfallkoordinator',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 171.5,
    saldoHours: 22.0,
    vacationTotal: 30,
    vacationUsed: 0,
    vacationPlanned: 15,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-09-10', status: 'valid' },
      { name: 'MPG-Beauftragter', validUntil: '2028-01-31', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'N',
    frsScore: 67,
    frsHistory: [44, 49, 55, 58, 63, 67],
    frsFactors: { backwardsRotations: 1, consecutiveNights: 4, shortRecoveryAfterNight: 1, cumulativeWorkload: 68 },
    wishStats: { submitted: 9, fulfilled: 6, weight: 1.35 },
    confidentialCollabPref: 'Bitte nicht zeitgleich mit Ben Jung im Nachtdienst einteilen',
    active: true,
  },
  {
    id: 'emp-5',
    persNr: '4B-105',
    name: 'Lea Wolf',
    role: 'Pflegefachfrau · Praxisanleitung',
    station: '4B Kardiologie',
    fte: 0.75,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 121.3,
    istHoursJan: 119.5,
    saldoHours: 4.5,
    vacationTotal: 30,
    vacationUsed: 3,
    vacationPlanned: 9,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Praxisanleitung (300h)', validUntil: '2028-10-12', status: 'valid' },
    ],
    restrictions: ['Max. 2 Nachtdienste pro Monat (vertraglich)'],
    shiftPreference: 'F',
    frsScore: 24,
    frsHistory: [22, 24, 21, 23, 25, 24],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 24 },
    wishStats: { submitted: 6, fulfilled: 5, weight: 1.1 },
    confidentialCollabPref: 'Gerne mit Anna Becker',
    active: true,
  },
  {
    id: 'emp-6',
    persNr: '4B-106',
    name: 'Tobias Braun',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 154.0,
    saldoHours: -3.5,
    vacationTotal: 30,
    vacationUsed: 6,
    vacationPlanned: 10,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-02-18', status: 'expiring' },
    ],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 38,
    frsHistory: [35, 36, 40, 39, 37, 38],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 36 },
    wishStats: { submitted: 8, fulfilled: 5, weight: 1.4 },
    confidentialCollabPref: 'Neutral',
    active: true,
  },
  {
    id: 'emp-7',
    persNr: '4B-107',
    name: 'Mira Krüger',
    role: 'Pflegefachfrau · Telemetrie-Spezialistin',
    station: '4B Kardiologie',
    fte: 0.8,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 129.4,
    istHoursJan: 131.0,
    saldoHours: 6.2,
    vacationTotal: 30,
    vacationUsed: 2,
    vacationPlanned: 11,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Monitor- & Telemetrie-Zertifikat', validUntil: '2028-05-20', status: 'valid' },
    ],
    restrictions: ['Keine Nachtdienste'],
    shiftPreference: 'F',
    frsScore: 27,
    frsHistory: [26, 28, 25, 27, 26, 27],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 27 },
    wishStats: { submitted: 5, fulfilled: 5, weight: 0.95 },
    confidentialCollabPref: 'Gerne mit Hanna Vogel',
    active: true,
  },
  {
    id: 'emp-8',
    persNr: '4B-108',
    name: 'Felix Lang',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 146.3,
    saldoHours: -7.0,
    vacationTotal: 30,
    vacationUsed: 1,
    vacationPlanned: 14,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-08-12', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 31,
    frsHistory: [30, 32, 34, 33, 30, 31],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 1, shortRecoveryAfterNight: 0, cumulativeWorkload: 31 },
    wishStats: { submitted: 7, fulfilled: 6, weight: 1.05 },
    active: true,
  },
  {
    id: 'emp-9',
    persNr: '4B-109',
    name: 'Hanna Vogel',
    role: 'Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 0.75,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 121.3,
    istHoursJan: 118.0,
    saldoHours: 1.8,
    vacationTotal: 30,
    vacationUsed: 4,
    vacationPlanned: 8,
    qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: [],
    shiftPreference: 'F',
    frsScore: 26,
    frsHistory: [24, 25, 27, 25, 26, 26],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 1, shortRecoveryAfterNight: 0, cumulativeWorkload: 26 },
    wishStats: { submitted: 6, fulfilled: 4, weight: 1.3 },
    active: true,
  },
  {
    id: 'emp-10',
    persNr: '4B-110',
    name: 'David Hahn',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 163.0,
    saldoHours: 9.4,
    vacationTotal: 30,
    vacationUsed: 3,
    vacationPlanned: 10,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Hygienebeauftragter', validUntil: '2028-03-15', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'N',
    frsScore: 52,
    frsHistory: [41, 45, 48, 50, 51, 52],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 3, shortRecoveryAfterNight: 1, cumulativeWorkload: 50 },
    wishStats: { submitted: 8, fulfilled: 7, weight: 1.0 },
    active: true,
  },
  {
    id: 'emp-11',
    persNr: '4B-111',
    name: 'Sophie Roth',
    role: 'Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 0.5,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 80.9,
    istHoursJan: 84.5,
    saldoHours: 5.5,
    vacationTotal: 30,
    vacationUsed: 2,
    vacationPlanned: 10,
    qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: ['Nur Werktags Mo–Fr (Betreuungszeit)'],
    shiftPreference: 'F',
    frsScore: 19,
    frsHistory: [18, 20, 19, 18, 20, 19],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 19 },
    wishStats: { submitted: 5, fulfilled: 5, weight: 0.9 },
    active: true,
  },
  {
    id: 'emp-12',
    persNr: '4B-112',
    name: 'Lukas Frank',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 158.0,
    saldoHours: 2.1,
    vacationTotal: 30,
    vacationUsed: 5,
    vacationPlanned: 9,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-07-01', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 36,
    frsHistory: [33, 35, 34, 37, 35, 36],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 36 },
    wishStats: { submitted: 7, fulfilled: 5, weight: 1.2 },
    active: true,
  },
  {
    id: 'emp-13',
    persNr: '4B-113',
    name: 'Elif Yılmaz',
    role: 'Pflegefachfrau · Praxisanleitung',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 162.5,
    saldoHours: 7.8,
    vacationTotal: 30,
    vacationUsed: 1,
    vacationPlanned: 12,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Praxisanleitung (300h)', validUntil: '2029-01-15', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'Flexibel',
    frsScore: 33,
    frsHistory: [31, 30, 32, 34, 33, 33],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 33 },
    wishStats: { submitted: 6, fulfilled: 6, weight: 0.95 },
    active: true,
  },
  {
    id: 'emp-14',
    persNr: '4B-114',
    name: 'Niklas Berg',
    role: 'Pflegefachhelfer (KPH)',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 155.0,
    saldoHours: -2.0,
    vacationTotal: 30,
    vacationUsed: 4,
    vacationPlanned: 10,
    qualifications: [{ name: 'Pflegefachhelfer (1-jährig)', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: [],
    shiftPreference: 'F',
    frsScore: 30,
    frsHistory: [29, 31, 28, 30, 31, 30],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 30 },
    wishStats: { submitted: 5, fulfilled: 4, weight: 1.15 },
    active: true,
  },
  {
    id: 'emp-15',
    persNr: '4B-115',
    name: 'Clara Kraus',
    role: 'Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 0.75,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 121.3,
    istHoursJan: 122.0,
    saldoHours: 3.4,
    vacationTotal: 30,
    vacationUsed: 3,
    vacationPlanned: 9,
    qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 28,
    frsHistory: [26, 27, 29, 28, 27, 28],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 1, shortRecoveryAfterNight: 0, cumulativeWorkload: 28 },
    wishStats: { submitted: 6, fulfilled: 5, weight: 1.1 },
    active: true,
  },
  {
    id: 'emp-16',
    persNr: '4B-116',
    name: 'Ben Jung',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 160.0,
    saldoHours: 4.0,
    vacationTotal: 30,
    vacationUsed: 2,
    vacationPlanned: 11,
    qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: [],
    shiftPreference: 'N',
    frsScore: 44,
    frsHistory: [39, 41, 43, 42, 45, 44],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 3, shortRecoveryAfterNight: 0, cumulativeWorkload: 44 },
    wishStats: { submitted: 7, fulfilled: 5, weight: 1.2 },
    active: true,
  },
  {
    id: 'emp-17',
    persNr: '4B-117',
    name: 'Laura Lorenz',
    role: 'Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 0.85,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 137.4,
    istHoursJan: 139.0,
    saldoHours: 6.1,
    vacationTotal: 30,
    vacationUsed: 0,
    vacationPlanned: 12,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Reanimationstraining (ALS)', validUntil: '2027-02-28', status: 'expiring' },
    ],
    restrictions: [],
    shiftPreference: 'F',
    frsScore: 32,
    frsHistory: [30, 31, 33, 32, 31, 32],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 1, shortRecoveryAfterNight: 0, cumulativeWorkload: 32 },
    wishStats: { submitted: 5, fulfilled: 4, weight: 1.15 },
    active: true,
  },
  {
    id: 'emp-18',
    persNr: '4B-118',
    name: 'Paul Simon',
    role: 'Auszubildender Pflege (3. LJ)',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 154.0,
    saldoHours: 0.0,
    vacationTotal: 30,
    vacationUsed: 5,
    vacationPlanned: 10,
    qualifications: [{ name: 'Auszubildender (Anleitungspflicht)', validUntil: '2027-09-30', status: 'valid' }],
    restrictions: ['Kein Nachtdienst ohne Praxisanleitung', 'Nicht als alleinige Fachkraft'],
    shiftPreference: 'F',
    frsScore: 21,
    frsHistory: [20, 22, 21, 20, 21, 21],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 21 },
    wishStats: { submitted: 4, fulfilled: 4, weight: 0.9 },
    active: true,
  },
  {
    id: 'emp-19',
    persNr: '4B-119',
    name: 'Nora Arnold',
    role: 'Pflegefachfrau',
    station: '4B Kardiologie',
    fte: 0.6,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 97.0,
    istHoursJan: 96.0,
    saldoHours: 1.5,
    vacationTotal: 30,
    vacationUsed: 3,
    vacationPlanned: 9,
    qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 23,
    frsHistory: [21, 22, 24, 23, 22, 23],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 23 },
    wishStats: { submitted: 6, fulfilled: 4, weight: 1.25 },
    active: true,
  },
  {
    id: 'emp-20',
    persNr: '4B-120',
    name: 'Emre Demir',
    role: 'Pflegefachmann',
    station: '4B Kardiologie',
    fte: 1.0,
    weeklyHoursBase: 38.5,
    workDaysPerWeek: 5,
    sollHoursJan: 161.7,
    istHoursJan: 164.0,
    saldoHours: 10.3,
    vacationTotal: 30,
    vacationUsed: 2,
    vacationPlanned: 11,
    qualifications: [
      { name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' },
      { name: 'Monitor- & Telemetrie-Zertifikat', validUntil: '2028-09-01', status: 'valid' },
    ],
    restrictions: [],
    shiftPreference: 'S',
    frsScore: 39,
    frsHistory: [36, 38, 37, 40, 38, 39],
    frsFactors: { backwardsRotations: 0, consecutiveNights: 2, shortRecoveryAfterNight: 0, cumulativeWorkload: 39 },
    wishStats: { submitted: 7, fulfilled: 6, weight: 1.05 },
    active: true,
  },
];

// Helper to generate realistic deterministic shifts for Jan 2027 (31 days) & Feb 2027 (28 days)
function buildInitialShifts(): ShiftAssignment[] {
  const assignments: ShiftAssignment[] = [];
  const patterns: ShiftCode[][] = [
    ['F', 'F', 'F', 'S', 'S', 'Frei', 'Frei'], // emp-1 Anna Becker (Today Wed 13 = idx 12 -> 12%7=5 -> override below for exact 8/9 today)
    ['F', 'F', 'F', 'F', 'F', 'Frei', 'Frei'], // emp-2 Markus Weber
    ['S', 'S', 'Frei', 'Frei', 'F', 'F', 'F'], // emp-3 Selin Kaya
    ['N', 'N', 'N', 'Frei', 'Frei', 'Frei', 'S'], // emp-4 Jonas Schmitt
    ['F', 'F', 'Frei', 'F', 'F', 'Frei', 'Frei'], // emp-5 Lea Wolf
    ['S', 'S', 'S', 'Frei', 'Frei', 'F', 'F'], // emp-6 Tobias Braun
    ['F', 'Frei', 'F', 'F', 'S', 'Frei', 'Frei'], // emp-7 Mira Krüger
    ['Frei', 'Frei', 'S', 'S', 'S', 'F', 'F'], // emp-8 Felix Lang
    ['F', 'F', 'Frei', 'Frei', 'F', 'F', 'Frei'], // emp-9 Hanna Vogel
    ['Frei', 'N', 'N', 'N', 'Frei', 'Frei', 'Frei'], // emp-10 David Hahn
    ['F', 'Frei', 'F', 'Frei', 'F', 'Frei', 'Frei'], // emp-11 Sophie Roth
    ['S', 'S', 'F', 'F', 'Frei', 'Frei', 'S'], // emp-12 Lukas Frank
    ['F', 'F', 'S', 'S', 'Frei', 'Frei', 'F'], // emp-13 Elif Yilmaz
    ['F', 'F', 'Frei', 'F', 'F', 'Frei', 'Frei'], // emp-14 Niklas Berg
    ['S', 'Frei', 'S', 'S', 'Frei', 'Frei', 'F'], // emp-15 Clara Kraus
    ['Frei', 'Frei', 'N', 'N', 'N', 'Frei', 'Frei'], // emp-16 Ben Jung
    ['F', 'F', 'F', 'Frei', 'Frei', 'S', 'S'], // emp-17 Laura Lorenz
    ['F', 'F', 'Frei', 'F', 'FB', 'Frei', 'Frei'], // emp-18 Paul Simon
    ['Frei', 'S', 'S', 'Frei', 'S', 'Frei', 'Frei'], // emp-19 Nora Arnold
    ['S', 'S', 'S', 'F', 'F', 'Frei', 'Frei'], // emp-20 Emre Demir
  ];

  // January 2027 (31 days)
  for (let day = 1; day <= 31; day++) {
    const date = `2027-01-${String(day).padStart(2, '0')}`;
    INITIAL_EMPLOYEES.forEach((emp, idx) => {
      let code: ShiftCode = patterns[idx % patterns.length][(day - 1 + idx) % 7];
      let fixed = false;
      let shortNotice = false;
      let reason = `Regelkonforme Zuweisung gemäß Qualifikationsmix & Präferenz (${emp.shiftPreference})`;

      // Exact matching for Mi 13.01.2027 ("Heute im Dienst": Früh 3/4 [1 sick = open], Spät 3/3, Nacht 2/2 => 8/9)
      if (date === '2027-01-13') {
        if (emp.id === 'emp-1') {
          code = 'F';
          fixed = true;
          reason = 'Praxisanleitung & Frühdienst-Leitung';
        } else if (emp.id === 'emp-2') {
          code = 'F';
          fixed = true;
          reason = 'Stationsleitung Tagesdienst';
        } else if (emp.id === 'emp-5') {
          code = 'F';
          reason = 'Frühdienst Besetzung';
        } else if (emp.id === 'emp-6') {
          code = 'K';
          shortNotice = true;
          reason = 'Krankmeldung am 13.01.2027 05:15 Uhr (Frühdienst unbesetzt -> Ersatzfall #ERS-01)';
        } else if (emp.id === 'emp-3' || emp.id === 'emp-12' || emp.id === 'emp-20') {
          code = 'S';
          reason = 'Spätdienst Sollbesetzung (3/3)';
        } else if (emp.id === 'emp-4' || emp.id === 'emp-10') {
          code = 'N';
          fixed = true;
          reason = 'Nachtdienst Sollbesetzung (2/2)';
        } else {
          code = 'Frei';
          reason = 'Planmäßige Ruhezeit / Ausgleich';
        }
      }

      // Create realistic open/understaffed days on 14.01 & 15.01 for replacement cases
      if (date === '2027-01-14' && emp.id === 'emp-6') {
        code = 'K';
        shortNotice = true;
        reason = 'Krankmeldung Folgetag -> Ersatzfall #ERS-02';
      }
      if (date === '2027-01-15' && emp.id === 'emp-17') {
        code = 'FB';
        fixed = true;
        reason = 'Pflicht-Reanimationstraining -> Ersatzfall #ERS-03';
      }

      // Approved vacation block for emp-11 (20.01 - 24.01)
      if (emp.id === 'emp-11' && day >= 20 && day <= 24) {
        code = 'U';
        fixed = true;
        reason = 'Genehmigter Erholungsurlaub';
      }

      assignments.push({
        id: `${date}_${emp.id}`,
        date,
        month: '2027-01',
        employeeId: emp.id,
        station: '4B Kardiologie',
        code,
        fixed,
        shortNotice,
        reason,
        updatedBy: 'Markus Weber',
        updatedAt: '2026-12-20 14:10',
      });
    });
  }

  // February 2027 (28 days - Draft)
  for (let day = 1; day <= 28; day++) {
    const date = `2027-02-${String(day).padStart(2, '0')}`;
    INITIAL_EMPLOYEES.forEach((emp, idx) => {
      let code: ShiftCode = patterns[(idx + 2) % patterns.length][(day + idx) % 7];
      // Enforce restriction: no nights for emp-2, emp-7, emp-18
      if (code === 'N' && (emp.id === 'emp-2' || emp.id === 'emp-7' || emp.id === 'emp-18')) {
        code = 'F';
      }
      assignments.push({
        id: `${date}_${emp.id}`,
        date,
        month: '2027-02',
        employeeId: emp.id,
        station: '4B Kardiologie',
        code,
        fixed: emp.id === 'emp-2' && day % 7 === 1,
        shortNotice: false,
        reason: 'KI-Vorentwurf Februar 2027 (Ausgewogen)',
        updatedBy: 'KI-Planungskern v4.2',
        updatedAt: '2027-01-10 09:00',
      });
    });
  }

  return assignments;
}

const INITIAL_PLANS: PlanVersion[] = [
  {
    id: 'plan-2027-01',
    month: '2027-01',
    version: 'v1.0 (Veröffentlicht)',
    status: 'Veröffentlicht',
    qualityScore: 81,
    coveragePct: 97,
    hardViolations: 0,
    wishFulfillmentPct: 84,
    fairnessScore: 82,
    avgFrs: 34,
    maxFrs: 67,
    scenarioName: 'Ausgewogen (Aktiv)',
    publishedAt: '18.12.2026 · 15:30',
    publishedBy: 'Markus Weber (Stationsleitung)',
  },
  {
    id: 'plan-2027-02',
    month: '2027-02',
    version: 'v0.3 (Entwurf)',
    status: 'Entwurf',
    qualityScore: 79,
    coveragePct: 95,
    hardViolations: 0,
    wishFulfillmentPct: 81,
    fairnessScore: 79,
    avgFrs: 33,
    maxFrs: 51,
    scenarioName: 'Basis-Vorentwurf',
  },
];

const INITIAL_WISHES: WishItem[] = [
  {
    id: 'w-1',
    employeeId: 'emp-1',
    employeeName: 'Anna Becker',
    date: '2027-02-06',
    type: 'Wunschfrei',
    priority: 'Stark',
    status: 'Offen',
    createdAt: '11.01.2027 · 16:20',
    source: 'Mobile',
  },
  {
    id: 'w-2',
    employeeId: 'emp-6',
    employeeName: 'Tobias Braun',
    date: '2027-02-14',
    type: 'Schichtwunsch (S)',
    priority: 'Normal',
    status: 'Offen',
    createdAt: '12.01.2027 · 08:15',
    source: 'Mobile',
  },
  {
    id: 'w-3',
    employeeId: 'emp-9',
    employeeName: 'Hanna Vogel',
    date: '2027-02-20',
    type: 'Wunschfrei',
    priority: 'Stark',
    status: 'Offen',
    createdAt: '12.01.2027 · 19:40',
    source: 'Mobile',
  },
  {
    id: 'w-4',
    employeeId: 'emp-4',
    employeeName: 'Jonas Schmitt',
    date: '2027-01-18',
    type: 'Wunschfrei',
    priority: 'Normal',
    status: 'Abgelehnt',
    rejectionReason: 'Mindestbesetzung',
    createdAt: '10.12.2026 · 11:05',
    source: 'Mobile',
  },
  {
    id: 'w-5',
    employeeId: 'emp-5',
    employeeName: 'Lea Wolf',
    date: '2027-01-24',
    type: 'Wunschfrei',
    priority: 'Stark',
    status: 'Erfüllt',
    createdAt: '08.12.2026 · 14:12',
    source: 'Web',
  },
];

const INITIAL_VACATIONS: VacationRequest[] = [
  {
    id: 'vac-1',
    employeeId: 'emp-1',
    employeeName: 'Anna Becker',
    startDate: '2027-02-15',
    endDate: '2027-02-19',
    days: 5,
    status: 'Offen',
    createdAt: '10.01.2027 · 10:15',
    source: 'Mobile',
  },
  {
    id: 'vac-2',
    employeeId: 'emp-8',
    employeeName: 'Felix Lang',
    startDate: '2027-02-16',
    endDate: '2027-02-20',
    days: 5,
    status: 'Offen',
    createdAt: '11.01.2027 · 13:50',
    source: 'Mobile',
  },
  {
    id: 'vac-3',
    employeeId: 'emp-13',
    employeeName: 'Elif Yılmaz',
    startDate: '2027-03-08',
    endDate: '2027-03-14',
    days: 5,
    status: 'Offen',
    createdAt: '12.01.2027 · 17:05',
    source: 'Web',
  },
  {
    id: 'vac-4',
    employeeId: 'emp-11',
    employeeName: 'Sophie Roth',
    startDate: '2027-01-20',
    endDate: '2027-01-24',
    days: 3,
    status: 'Genehmigt',
    createdAt: '02.12.2026 · 09:00',
    source: 'Mobile',
  },
];

const INITIAL_ABSENCES: AbsenceRecord[] = [
  {
    id: 'abs-1',
    employeeId: 'emp-6',
    employeeName: 'Tobias Braun',
    category: 'Krankmeldung',
    startDate: '2027-01-13',
    endDate: '2027-01-14',
    status: 'Gemeldet',
    reportedVia: 'Mobile App',
    reportedAt: '13.01.2027 · 05:15 Uhr',
    affectedShifts: ['2027-01-13 (Früh)', '2027-01-14 (Früh)'],
  },
];

const INITIAL_REPLACEMENTS: ReplacementCase[] = [
  {
    id: 'ers-1',
    date: '2027-01-13',
    shiftCode: 'F',
    station: '4B Kardiologie',
    triggerReason: 'Kurzfristige Abwesenheit (Tobias Braun)',
    urgency: 'Kritisch (<24h)',
    status: 'Anfragen aktiv',
    createdAt: '13.01.2027 · 05:16 Uhr',
    candidates: [
      {
        employeeId: 'emp-8',
        name: 'Felix Lang',
        qualification: 'Exam. Pflegefachperson · ALS',
        score: 94,
        restHours: 36,
        quarterAssignments: 0,
        saldoHours: -7.0,
        frsScore: 31,
        wave: 1,
        requestStatus: 'Angefragt',
        eligible: true,
      },
      {
        employeeId: 'emp-9',
        name: 'Hanna Vogel',
        qualification: 'Exam. Pflegefachperson',
        score: 88,
        restHours: 16,
        quarterAssignments: 1,
        saldoHours: 1.8,
        frsScore: 26,
        wave: 1,
        requestStatus: 'Angefragt',
        eligible: true,
      },
      {
        employeeId: 'emp-4',
        name: 'Jonas Schmitt',
        qualification: 'Exam. Pflegefachperson · Notfall',
        score: 72,
        restHours: 14,
        quarterAssignments: 2,
        saldoHours: 22.0,
        frsScore: 67,
        wave: 2,
        requestStatus: 'Bereit',
        eligible: true,
      },
    ],
  },
  {
    id: 'ers-2',
    date: '2027-01-14',
    shiftCode: 'F',
    station: '4B Kardiologie',
    triggerReason: 'Folgetag Abwesenheit (Tobias Braun)',
    urgency: 'Hoch (<72h)',
    status: 'Offen',
    createdAt: '13.01.2027 · 05:16 Uhr',
    candidates: [
      {
        employeeId: 'emp-14',
        name: 'Niklas Berg',
        qualification: 'Pflegefachhelfer (KPH)',
        score: 85,
        restHours: 24,
        quarterAssignments: 0,
        saldoHours: -2.0,
        frsScore: 30,
        wave: 1,
        requestStatus: 'Bereit',
        eligible: true,
      },
      {
        employeeId: 'emp-19',
        name: 'Nora Arnold',
        qualification: 'Exam. Pflegefachperson',
        score: 81,
        restHours: 18,
        quarterAssignments: 1,
        saldoHours: 1.5,
        frsScore: 23,
        wave: 1,
        requestStatus: 'Bereit',
        eligible: true,
      },
    ],
  },
  {
    id: 'ers-3',
    date: '2027-01-15',
    shiftCode: 'F',
    station: '4B Kardiologie',
    triggerReason: 'Pflichtfortbildung ALS (Laura Lorenz)',
    urgency: 'Hoch (<72h)',
    status: 'Offen',
    createdAt: '11.01.2027 · 10:00 Uhr',
    candidates: [
      {
        employeeId: 'emp-11',
        name: 'Sophie Roth',
        qualification: 'Exam. Pflegefachperson',
        score: 91,
        restHours: 24,
        quarterAssignments: 0,
        saldoHours: 5.5,
        frsScore: 19,
        wave: 1,
        requestStatus: 'Bereit',
        eligible: true,
      },
      {
        employeeId: 'emp-15',
        name: 'Clara Kraus',
        qualification: 'Exam. Pflegefachperson',
        score: 84,
        restHours: 16,
        quarterAssignments: 1,
        saldoHours: 3.4,
        frsScore: 28,
        wave: 1,
        requestStatus: 'Bereit',
        eligible: true,
      },
    ],
  },
];

const INITIAL_SWAPS: SwapRequest[] = [
  {
    id: 'swp-1',
    requesterId: 'emp-12',
    requesterName: 'Lukas Frank',
    targetId: 'emp-8',
    targetName: 'Felix Lang',
    date: '2027-01-19',
    requesterShift: 'S',
    targetShift: 'F',
    ruleCheckPassed: true,
    ruleSummary: 'Ruhezeit 16.0h (≥ 11h) · Qualifikation gleichwertig · Sollstunden ausgeglichen',
    status: 'Prüfung Leitung',
    createdAt: '12.01.2027 · 18:22',
    source: 'Mobile',
  },
  {
    id: 'swp-2',
    requesterId: 'emp-15',
    requesterName: 'Clara Kraus',
    targetId: 'emp-9',
    targetName: 'Hanna Vogel',
    date: '2027-01-23',
    requesterShift: 'F',
    targetShift: 'Frei',
    ruleCheckPassed: true,
    ruleSummary: 'Ruhezeit 24.0h (≥ 11h) · Besetzung 4/4 gesichert',
    status: 'Wartet auf Partner',
    createdAt: '13.01.2027 · 06:50',
    source: 'Mobile',
  },
];

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'ntf-1',
    category: 'Kritisch',
    title: 'Kurzfristiger Dienstausfall Frühdienst 13.01.',
    message: 'Station 4B: Frühdienst 13.01.2027 unbesetzt (3/4). Ersatzfall #ERS-01 gestartet.',
    pushPreviewNeutral: 'Schichtwerk: Neue dringende Dienstplan-Information für Ihre Station.',
    targetRole: 'all',
    timestamp: '13.01.2027 · 05:16',
    read: false,
    readReceiptRequired: true,
    escalationLevel: 'Stufe 1: Stationsleitung benachrichtigt (Eskalation PDL in 45 Min)',
  },
  {
    id: 'ntf-2',
    category: 'Ersatz',
    title: 'Ersatzanfragen Welle 1 versendet (Frühdienst 13.01.)',
    message: 'Felix Lang (Score 94) und Hanna Vogel (Score 88) wurden per Push angefragt.',
    pushPreviewNeutral: 'Schichtwerk: Neue freiwillige Einspring-Anfrage verfügbar.',
    targetRole: 'leitung',
    timestamp: '13.01.2027 · 05:18',
    read: false,
    readReceiptRequired: false,
  },
  {
    id: 'ntf-3',
    category: 'Urlaub',
    title: 'Neuer Urlaubsantrag (15.02.–19.02.2027)',
    message: 'Anna Becker hat 5 Urlaubstage beantragt. Prüfung auf Praxisanleitungs-Abdeckung empfohlen.',
    pushPreviewNeutral: 'Schichtwerk: Neuer Antrag im Genehmigungseingang.',
    targetRole: 'leitung',
    timestamp: '10.01.2027 · 10:15',
    read: true,
    readReceiptRequired: false,
  },
  {
    id: 'ntf-4',
    category: 'Planänderung',
    title: 'Diensttausch-Antrag für Di, 19.01.2027 bereit zur Freigabe',
    message: 'Lukas Frank ↔ Felix Lang (S ↔ F). Regelprüfung ohne Konflikte bestanden.',
    pushPreviewNeutral: 'Schichtwerk: Statusaktualisierung zu einem Diensttausch.',
    targetRole: 'leitung',
    timestamp: '12.01.2027 · 18:25',
    read: false,
    readReceiptRequired: true,
  },
];

const INITIAL_RULES: RuleItem[] = [
  {
    id: 'r-1',
    code: 'R-ARBZG-05-01',
    category: 'Arbeitszeitgesetz',
    name: 'Mindestruhezeit zwischen zwei Diensten',
    description: 'Nach Beendigung der täglichen Arbeitszeit muss eine ununterbrochene Ruhezeit von mindestens 11 Stunden eingehalten werden (§ 5 ArbZG).',
    severity: 'Hart (Blockierend)',
    parameterValue: '11,0 Stunden (660 Min.)',
    active: true,
  },
  {
    id: 'r-2',
    code: 'R-TVOED-07-02',
    category: 'Tarifvertrag / TVöD',
    name: 'Maximale Nachtdienstfolge',
    description: 'Höchstens 4 aufeinanderfolgende Nachtdienste zulässig; danach mindestens 48 Stunden Erholungszeit.',
    severity: 'Hart (Blockierend)',
    parameterValue: 'Max. 4 Nächte in Folge',
    active: true,
  },
  {
    id: 'r-3',
    code: 'R-ARBZG-03-04',
    category: 'Arbeitszeitgesetz',
    name: 'Maximale Arbeitstage am Stück',
    description: 'Maximal 6 aufeinanderfolgende Arbeitstage ohne freien Ausgleichstag.',
    severity: 'Hart (Blockierend)',
    parameterValue: 'Max. 6 Tage',
    active: true,
  },
  {
    id: 'r-4',
    code: 'R-QUAL-04-01',
    category: 'Qualifikation',
    name: 'Fachkraftquote & Praxisanleitung',
    description: 'Jede Schicht benötigt mindestens 2 examinierte Pflegefachpersonen; Auszubildende zählen nicht als alleinige Fachkraft.',
    severity: 'Hart (Blockierend)',
    parameterValue: 'Min. 2 Exam. PFK / Schicht',
    active: true,
  },
  {
    id: 'r-5',
    code: 'R-PREV-04-03',
    category: 'Fairness & Prävention',
    name: 'Fatigue-Präventionsschwelle (FRS > 60)',
    description: 'Erhöhter Belastungsindikator (>60) erzeugt einen transparenten Hinweis, führt aber NIE zu automatischem Ausschluss (M4-R03).',
    severity: 'Weich (Warnung)',
    parameterValue: 'Schwelle 60 / 100 (Hinweis)',
    active: true,
  },
];

const INITIAL_SETTINGS: StationSettings = {
  id: 'station-4b',
  rulesetVersion: 'RS-2027.1',
  rulesetStatus: 'Aktiv',
  allowStrongWishes: true,
  strongWishQuota: 3,
  allowShiftTimeWishes: true,
  allowCollabWishes: true,
  maxSimultaneousVacations: 3,
  autoApproveValidSwaps: false,
  quietHoursEnabled: true,
  retentionDaysAudit: 365,
  retentionDaysHealthLogs: 90,
};

const INITIAL_AUDIT: AuditEntry[] = [
  {
    id: 'aud-1',
    timestamp: '13.01.2027 · 05:16:04',
    actorName: 'System / Mobile Sync',
    actorRole: 'Schnittstelle',
    module: 'M5 Krankmeldungen',
    action: 'Abwesenheit erfasst & Ersatzfall #ERS-01 angelegt',
    details: 'Kategorie: Krankmeldung (13.01.–14.01.2027), keine Gesundheitsdaten gespeichert (M5-R01).',
    hash: '0x8f4e...c91a',
  },
  {
    id: 'aud-2',
    timestamp: '10.01.2027 · 09:00:12',
    actorName: 'Markus Weber',
    actorRole: 'Stationsleitung',
    module: 'M2 KI-Dienstplanung',
    action: 'Vorentwurf Februar 2027 (v0.3) generiert',
    details: 'Szenario: Ausgewogen · 0 harte Regelverstöße · Planqualität 79/100.',
    hash: '0x3b12...77d0',
  },
  {
    id: 'aud-3',
    timestamp: '02.01.2027 · 14:00:00',
    actorName: 'Dr. Claudia Hoffmann & Gremium Personalrat',
    actorRole: 'PDL / Personalvertretung',
    module: 'Regelwerk RS-2027.1',
    action: 'Vier-Augen-Freigabe & Mitbestimmung erteilt',
    details: 'Regelwerk RS-2027.1 für Stationen 4B, 3A, 5C, ITS aktiviert.',
    hash: '0x9a04...e41f',
  },
];

// ============================================================================
// UTILITY & RULE ENGINE FUNCTIONS
// ============================================================================
function calculateSollHours(fte: number, weeklyBase = 38.5, workDays = 5, monthDays = 21): number {
  const dailyHours = (weeklyBase * workDays) / 5 / 5; // standard daily hours
  return Math.round(dailyHours * monthDays * fte * 10) / 10;
}

function checkTransitionRule(prevShift: ShiftCode, nextShift: ShiftCode): {
  valid: boolean;
  restHours: number;
  ruleCode: string;
  explanation: string;
} {
  if (prevShift === 'Frei' || prevShift === 'U' || prevShift === 'FB' || prevShift === 'K') {
    return { valid: true, restHours: 24, ruleCode: 'OK', explanation: 'Ausreichende Ruhezeit vorhanden.' };
  }
  if (nextShift === 'Frei' || nextShift === 'U' || nextShift === 'FB' || nextShift === 'K') {
    return { valid: true, restHours: 24, ruleCode: 'OK', explanation: 'Freier Tag / Abwesenheit.' };
  }
  // Spät (ends 22:00) -> Früh (starts 06:00 next day) = 8.0h (or 7.75h incl. handover) < 11h!
  if (prevShift === 'S' && nextShift === 'F') {
    return {
      valid: false,
      restHours: 7.75,
      ruleCode: 'R-ARBZG-05-01',
      explanation:
        'Verstoß gegen § 5 ArbZG: Zwischen Spätdienstende (22:00 Uhr, inkl. Übergabe 22:15 Uhr) und Frühdienstbeginn (06:00 Uhr) liegen nur 7,75 Stunden (gesetzliches Minimum: 11,0 Stunden).',
    };
  }
  // Nacht (ends 06:30) -> Früh (06:00) or Spät (13:45 = 7.25h < 11h)
  if (prevShift === 'N' && (nextShift === 'F' || nextShift === 'S')) {
    return {
      valid: false,
      restHours: nextShift === 'F' ? 0 : 7.25,
      ruleCode: 'R-ARBZG-05-01',
      explanation:
        'Verstoß gegen § 5 ArbZG: Nach Nachtdienstende (06:30 Uhr) ist am selben/nächsten Tag kein Früh- oder Spätdienst möglich (Ruhezeit < 11,0 Stunden).',
    };
  }
  return {
    valid: true,
    restHours: 16.0,
    ruleCode: 'R-ARBZG-05-01',
    explanation: 'Ruhezeit ≥ 11,0 Stunden eingehalten.',
  };
}

function generatePseudoHash(seed: string): string {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
  }
  return '0x' + (h >>> 0).toString(16).padStart(8, '0') + '...f42';
}

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  // Auth & Firebase Sync State
  const [fbReady, setFbReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [currentUser, setCurrentUser] = useState<RoleUser | null>(null);
  const [showRoleSwitcher, setShowRoleSwitcher] = useState(true);
  const [activeNav, setActiveNav] = useState<string>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Shared Firestore Collections State
  const [employees, setEmployees] = useState<Employee[]>(INITIAL_EMPLOYEES);
  const [shifts, setShifts] = useState<ShiftAssignment[]>(() => buildInitialShifts());
  const [plans, setPlans] = useState<PlanVersion[]>(INITIAL_PLANS);
  const [wishes, setWishes] = useState<WishItem[]>(INITIAL_WISHES);
  const [vacations, setVacations] = useState<VacationRequest[]>(INITIAL_VACATIONS);
  const [absences, setAbsences] = useState<AbsenceRecord[]>(INITIAL_ABSENCES);
  const [replacements, setReplacements] = useState<ReplacementCase[]>(INITIAL_REPLACEMENTS);
  const [swaps, setSwaps] = useState<SwapRequest[]>(INITIAL_SWAPS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [rules, setRules] = useState<RuleItem[]>(INITIAL_RULES);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>(INITIAL_AUDIT);
  const [settings, setSettings] = useState<StationSettings>(INITIAL_SETTINGS);

  // Global Toast Feedback
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  // Module-specific interactive states
  const [selectedStationFilter, setSelectedStationFilter] = useState<string>('4B Kardiologie');

  // M1 State
  const [empSearch, setEmpSearch] = useState('');
  const [empFilterQual, setEmpFilterQual] = useState('all');
  const [selectedEmpId, setSelectedEmpId] = useState<string | null>(null);
  const [empDrawerTab, setEmpDrawerTab] = useState<'stammdaten' | 'qualifikationen' | 'restriktionen' | 'verlauf'>(
    'stammdaten'
  );
  const [showNewEmpModal, setShowNewEmpModal] = useState(false);
  const [newEmpForm, setNewEmpForm] = useState({
    name: '',
    role: 'Pflegefachperson',
    fte: 1.0,
    shiftPreference: 'Flexibel' as 'F' | 'S' | 'N' | 'Flexibel',
  });

  // M2 State
  const [planMonth, setPlanMonth] = useState<'2027-01' | '2027-02'>('2027-01');
  const [planView, setPlanView] = useState<'monat' | 'woche' | 'tag' | 'bedarf' | 'konflikte' | 'versionen'>('monat');
  const [weekStartDay, setWeekStartDay] = useState<number>(12); // Jan 12-18 around today (13th)
  const [selectedDayDetail, setSelectedDayDetail] = useState<string>('2027-01-13');
  const [editingCell, setEditingCell] = useState<{ employeeId: string; date: string } | null>(null);
  const [ruleViolationModal, setRuleViolationModal] = useState<{
    employeeId: string;
    date: string;
    attemptedShift: ShiftCode;
    ruleCode: string;
    explanation: string;
    alternatives: { label: string; shift: ShiftCode; reason: string }[];
  } | null>(null);
  const [showAiGeneratorModal, setShowAiGeneratorModal] = useState(false);
  const [selectedScenario, setSelectedScenario] = useState<'ausgewogen' | 'praeferenz' | 'erholung'>('ausgewogen');
  const [draggedShift, setDraggedShift] = useState<{ employeeId: string; date: string; code: ShiftCode } | null>(null);

  // M3 State
  const [m3Tab, setM3Tab] = useState<'uebersicht' | 'kalender' | 'wuensche' | 'einstellungen'>('wuensche');
  const [rejectWishModal, setRejectWishModal] = useState<WishItem | null>(null);
  const [selectedWishRejectReason, setSelectedWishRejectReason] =
    useState<WishItem['rejectionReason']>('Mindestbesetzung');

  // M4 State
  const [selectedFrsEmpId, setSelectedFrsEmpId] = useState<string>('emp-4');

  // M5 State
  const [showNewAbsenceModal, setShowNewAbsenceModal] = useState(false);
  const [absenceForm, setAbsenceForm] = useState({
    employeeId: 'emp-12',
    category: 'Krankmeldung' as AbsenceRecord['category'],
    startDate: '2027-01-14',
    endDate: '2027-01-15',
  });

  // M6 State
  const [selectedReplacementId, setSelectedReplacementId] = useState<string>('ers-1');
  const [highFrsConfirmModal, setHighFrsConfirmModal] = useState<{
    caseId: string;
    candidate: ReplacementCandidate;
  } | null>(null);

  // M7 State
  const [m7Tab, setM7Tab] = useState<'antraege' | 'kalender' | 'konten'>('antraege');
  const [rejectVacModal, setRejectVacModal] = useState<VacationRequest | null>(null);
  const [vacRejectReason, setVacRejectReason] = useState('Mindestbesetzung im Zeitraum nicht gewährleistet');

  // M8 State
  const [notifFilter, setNotifFilter] = useState<string>('Alle');

  // M10 State
  const [m10Tab, setM10Tab] = useState<'fairness' | 'besetzung' | 'belastung' | 'abwesenheit' | 'stabilitaet'>(
    'fairness'
  );

  // Platform / Compliance State
  const [complianceTab, setComplianceTab] = useState<'regeln' | 'sandbox' | 'workflow' | 'rollen' | 'audit'>('regeln');
  const [sandboxPrev, setSandboxPrev] = useState<ShiftCode>('S');
  const [sandboxNext, setSandboxNext] = useState<ShiftCode>('F');
  const [auditSearch, setAuditSearch] = useState('');

  // PDL Escalation Modal
  const [supportRequestStation, setSupportRequestStation] = useState<string | null>(null);

  // ============================================================================
  // FIREBASE AUTH & REAL-TIME LISTENERS
  // ============================================================================
  useEffect(() => {
    let mounted = true;
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.warn('Firebase auth fallback active:', err);
        if (mounted) {
          setFbReady(true);
          setSyncStatus('offline');
        }
      }
    };
    initAuth();
    const unsub = onAuthStateChanged(auth, (u) => {
      if (u && mounted) {
        setFbReady(true);
      }
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Seed initial demo state into Firestore if empty, and subscribe to live updates
  useEffect(() => {
    if (!fbReady) return;

    const seedIfEmpty = async () => {
      try {
        const empSnap = await getDocs(getSharedCol('employees'));
        if (empSnap.empty) {
          await seedDatabaseToFirestore();
        }
        setSyncStatus('live');
      } catch (e) {
        console.warn('Firestore seed check error:', e);
        setSyncStatus('offline');
      }
    };
    seedIfEmpty();

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        getSharedCol('employees'),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs.map((d) => d.data() as Employee);
            list.sort((a, b) => a.persNr.localeCompare(b.persNr));
            setEmployees(list);
            setSyncStatus('live');
          }
        },
        (err) => console.warn('employees sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('shifts'),
        (snap) => {
          if (!snap.empty) {
            setShifts(snap.docs.map((d) => d.data() as ShiftAssignment));
          }
        },
        (err) => console.warn('shifts sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('plans'),
        (snap) => {
          if (!snap.empty) {
            setPlans(snap.docs.map((d) => d.data() as PlanVersion));
          }
        },
        (err) => console.warn('plans sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('wishes'),
        (snap) => {
          if (!snap.empty) {
            setWishes(snap.docs.map((d) => d.data() as WishItem));
          }
        },
        (err) => console.warn('wishes sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('vacations'),
        (snap) => {
          if (!snap.empty) {
            setVacations(snap.docs.map((d) => d.data() as VacationRequest));
          }
        },
        (err) => console.warn('vacations sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('absences'),
        (snap) => {
          if (!snap.empty) {
            setAbsences(snap.docs.map((d) => d.data() as AbsenceRecord));
          }
        },
        (err) => console.warn('absences sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('replacements'),
        (snap) => {
          if (!snap.empty) {
            setReplacements(snap.docs.map((d) => d.data() as ReplacementCase));
          }
        },
        (err) => console.warn('replacements sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('swaps'),
        (snap) => {
          if (!snap.empty) {
            setSwaps(snap.docs.map((d) => d.data() as SwapRequest));
          }
        },
        (err) => console.warn('swaps sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('notifications'),
        (snap) => {
          if (!snap.empty) {
            setNotifications(snap.docs.map((d) => d.data() as NotificationItem));
          }
        },
        (err) => console.warn('notifications sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('rules'),
        (snap) => {
          if (!snap.empty) {
            setRules(snap.docs.map((d) => d.data() as RuleItem));
          }
        },
        (err) => console.warn('rules sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('auditLog'),
        (snap) => {
          if (!snap.empty) {
            const items = snap.docs.map((d) => d.data() as AuditEntry);
            items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
            setAuditLog(items);
          }
        },
        (err) => console.warn('auditLog sync err', err)
      )
    );

    unsubs.push(
      onSnapshot(
        getSharedCol('stationSettings'),
        (snap) => {
          if (!snap.empty) {
            setSettings(snap.docs[0].data() as StationSettings);
          }
        },
        (err) => console.warn('stationSettings sync err', err)
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [fbReady]);

  // Seed / Reset helper writing cleanly in chunks to Firestore
  const seedDatabaseToFirestore = async () => {
    const initialShifts = buildInitialShifts();
    setEmployees(INITIAL_EMPLOYEES);
    setShifts(initialShifts);
    setPlans(INITIAL_PLANS);
    setWishes(INITIAL_WISHES);
    setVacations(INITIAL_VACATIONS);
    setAbsences(INITIAL_ABSENCES);
    setReplacements(INITIAL_REPLACEMENTS);
    setSwaps(INITIAL_SWAPS);
    setNotifications(INITIAL_NOTIFICATIONS);
    setRules(INITIAL_RULES);
    setAuditLog(INITIAL_AUDIT);
    setSettings(INITIAL_SETTINGS);

    try {
      const batch1 = writeBatch(db);
      INITIAL_EMPLOYEES.forEach((e) => batch1.set(getSharedDoc('employees', e.id), e));
      INITIAL_PLANS.forEach((p) => batch1.set(getSharedDoc('plans', p.id), p));
      INITIAL_WISHES.forEach((w) => batch1.set(getSharedDoc('wishes', w.id), w));
      INITIAL_VACATIONS.forEach((v) => batch1.set(getSharedDoc('vacations', v.id), v));
      INITIAL_ABSENCES.forEach((a) => batch1.set(getSharedDoc('absences', a.id), a));
      INITIAL_REPLACEMENTS.forEach((r) => batch1.set(getSharedDoc('replacements', r.id), r));
      INITIAL_SWAPS.forEach((s) => batch1.set(getSharedDoc('swaps', s.id), s));
      INITIAL_NOTIFICATIONS.forEach((n) => batch1.set(getSharedDoc('notifications', n.id), n));
      INITIAL_RULES.forEach((r) => batch1.set(getSharedDoc('rules', r.id), r));
      INITIAL_AUDIT.forEach((a) => batch1.set(getSharedDoc('auditLog', a.id), a));
      batch1.set(getSharedDoc('stationSettings', INITIAL_SETTINGS.id), INITIAL_SETTINGS);
      await batch1.commit();

      // Write shifts in chunks of 400
      for (let i = 0; i < initialShifts.length; i += 400) {
        const chunk = initialShifts.slice(i, i + 400);
        const sb = writeBatch(db);
        chunk.forEach((sh) => sb.set(getSharedDoc('shifts', sh.id), sh));
        await sb.commit();
      }
    } catch (err) {
      console.warn('Firestore write warning:', err);
    }
  };

  const handleResetDemo = async () => {
    showToast('info', 'Demo-Datenbestand wird auf Ausgangszustand (13.01.2027, 07:42 Uhr) zurückgesetzt...');
    await seedDatabaseToFirestore();
    await appendAudit('System / Demo-Reset', 'Demo-Zustand vollständig wiederhergestellt');
    showToast('success', 'Demo erfolgreich zurückgesetzt & mit Mobile synchronisiert.');
  };

  // ============================================================================
  // AUDIT & NOTIFICATION HELPERS (Enforcing "i. V." for Stellv. Stationsleitung)
  // ============================================================================
  const getActorSignature = () => {
    if (!currentUser) return 'System';
    if (currentUser.role === 'stellv_stationsleitung') {
      return `${currentUser.name} (i. V.)`;
    }
    return currentUser.name;
  };

  const appendAudit = async (module: string, action: string, details = '') => {
    const id = `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const nowStr = `13.01.2027 · 07:${String(42 + (auditLog.length % 17)).padStart(2, '0')}:${String(
      new Date().getSeconds()
    ).padStart(2, '0')}`;
    const entry: AuditEntry = {
      id,
      timestamp: nowStr,
      actorName: getActorSignature(),
      actorRole: currentUser?.roleLabel || 'System',
      module,
      action,
      details,
      hash: generatePseudoHash(id + action + details),
    };
    setAuditLog((prev) => [entry, ...prev]);
    try {
      await setDoc(getSharedDoc('auditLog', id), entry);
    } catch (e) {
      console.warn(e);
    }
  };

  const pushNotification = async (
    category: NotificationItem['category'],
    title: string,
    message: string,
    pushPreviewNeutral: string,
    readReceiptRequired = false
  ) => {
    const id = `ntf-${Date.now()}`;
    const item: NotificationItem = {
      id,
      category,
      title,
      message,
      pushPreviewNeutral,
      targetRole: 'all',
      timestamp: '13.01.2027 · 07:43',
      read: false,
      readReceiptRequired,
    };
    setNotifications((prev) => [item, ...prev]);
    try {
      await setDoc(getSharedDoc('notifications', id), item);
    } catch (e) {
      console.warn(e);
    }
  };

  // ============================================================================
  // RBAC PERMISSION MATRIX (Strictly enforcing Part VI, Part VII & Annex A)
  // ============================================================================
  const permissions = useMemo(() => {
    const r = currentUser?.role || 'stationsleitung';
    return {
      canEditRoster: r === 'stationsleitung' || r === 'stellv_stationsleitung',
      canPublishRoster: r === 'stationsleitung' || r === 'stellv_stationsleitung',
      canEditContracts: r === 'personalabteilung' || r === 'admin',
      canViewConfidentialWishes:
        r === 'stationsleitung' || r === 'stellv_stationsleitung' || r === 'pflegefachperson', // Explicitly FALSE for admin, pdl, direktion, hr, dsb!
      canViewIndividualFrs:
        r === 'stationsleitung' || r === 'stellv_stationsleitung' || r === 'pflegefachperson', // PDL, Direktion, Personalrat only aggregated >= 5!
      canApproveVacationsAndSwaps: r === 'stationsleitung' || r === 'stellv_stationsleitung',
      canManageReplacements: r === 'stationsleitung' || r === 'stellv_stationsleitung',
      canApproveRulesetPDL: r === 'pdl',
      canCoDetermineRulesetBR: r === 'personalrat',
      canDraftRulesetAdmin: r === 'admin',
      isMultiStationExecutive: r === 'pdl' || r === 'direktion',
      isPrivacyOfficer: r === 'datenschutz',
    };
  }, [currentUser]);

  // ============================================================================
  // COMPUTED METRICS FOR DASHBOARD & MODULES
  // ============================================================================
  const todayAssignments = useMemo(() => shifts.filter((s) => s.date === TODAY_ISO), [shifts]);

  const todayStaffing = useMemo(() => {
    const f = todayAssignments.filter((s) => s.code === 'F');
    const s = todayAssignments.filter((s) => s.code === 'S');
    const n = todayAssignments.filter((s) => s.code === 'N');
    return {
      fCount: f.length,
      fTarget: 4,
      sCount: s.length,
      sTarget: 3,
      nCount: n.length,
      nTarget: 2,
      totalPresent: f.length + s.length + n.length,
      totalTarget: 9,
      fStaff: f.map((x) => employees.find((e) => e.id === x.employeeId)?.name || x.employeeId),
      sStaff: s.map((x) => employees.find((e) => e.id === x.employeeId)?.name || x.employeeId),
      nStaff: n.map((x) => employees.find((e) => e.id === x.employeeId)?.name || x.employeeId),
    };
  }, [todayAssignments, employees]);

  const openReplacementsCount = useMemo(
    () => replacements.filter((r) => r.status !== 'Besetzt').length,
    [replacements]
  );
  const openVacationsCount = useMemo(() => vacations.filter((v) => v.status === 'Offen').length, [vacations]);
  const openWishesCount = useMemo(() => wishes.filter((w) => w.status === 'Offen').length, [wishes]);
  const activeAbsencesCount = useMemo(() => absences.filter((a) => a.status !== 'Beendet').length, [absences]);
  const highFrsCount = useMemo(() => employees.filter((e) => e.frsScore > 60).length, [employees]);
  const unreadNotifCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  // 14-day staffing forecast (Jan 13 - Jan 26)
  const forecast14Days = useMemo(() => {
    const res: { date: string; label: string; planned: number; target: number }[] = [];
    for (let d = 13; d <= 26; d++) {
      const iso = `2027-01-${String(d).padStart(2, '0')}`;
      const dayShifts = shifts.filter(
        (s) => s.date === iso && (s.code === 'F' || s.code === 'S' || s.code === 'N')
      );
      res.push({
        date: iso,
        label: `${d}.01.`,
        planned: dayShifts.length,
        target: 9,
      });
    }
    return res;
  }, [shifts]);

  // ============================================================================
  // CORE INTERACTIVE ACTIONS (Persisting to Firestore in real time)
  // ============================================================================

  // M2: Assign Shift with Real-Time Rule Engine check
  const handleAssignShift = async (
    employeeId: string,
    date: string,
    newCode: ShiftCode,
    bypassWarning = false
  ) => {
    if (!permissions.canEditRoster) {
      showToast('error', 'Keine Berechtigung zur Dienstplanänderung in dieser Rolle.');
      return;
    }
    const dayNum = parseInt(date.split('-')[2], 10);
    const monthPrefix = date.slice(0, 7);

    // Check previous day transition rule
    if (dayNum > 1 && !bypassWarning) {
      const prevDate = `${monthPrefix}-${String(dayNum - 1).padStart(2, '0')}`;
      const prevAssignment = shifts.find((s) => s.employeeId === employeeId && s.date === prevDate);
      if (prevAssignment) {
        const check = checkTransitionRule(prevAssignment.code, newCode);
        if (!check.valid) {
          setRuleViolationModal({
            employeeId,
            date,
            attemptedShift: newCode,
            ruleCode: check.ruleCode,
            explanation: check.explanation,
            alternatives: [
              {
                label: 'Spätdienst (S) statt Früh',
                shift: 'S',
                reason: 'Ruhezeit 15,5 Std. (≥ 11h eingehalten)',
              },
              {
                label: 'Freier Ausgleichstag (Frei)',
                shift: 'Frei',
                reason: 'Volle Erholung, kein Regelverstoß',
              },
              {
                label: 'Nachtdienst (N) ab 21:30 Uhr',
                shift: 'N',
                reason: 'Ruhezeit 23,5 Std. zwischen Spät & Nacht',
              },
            ],
          });
          return;
        }
      }
    }

    const id = `${date}_${employeeId}`;
    const existing = shifts.find((s) => s.id === id);
    const isPublishedMonth = plans.find((p) => p.month === monthPrefix)?.status === 'Veröffentlicht';
    const updated: ShiftAssignment = {
      id,
      date,
      month: monthPrefix as '2027-01' | '2027-02',
      employeeId,
      station: '4B Kardiologie',
      code: newCode,
      fixed: existing?.fixed || false,
      shortNotice: isPublishedMonth && dayNum <= 16,
      reason: `Manuelle Zuweisung (${newCode}) durch ${getActorSignature()}`,
      updatedBy: getActorSignature(),
      updatedAt: SIMULATED_NOW,
    };

    setShifts((prev) => prev.map((s) => (s.id === id ? updated : s)));
    setEditingCell(null);
    setRuleViolationModal(null);

    try {
      await setDoc(getSharedDoc('shifts', id), updated);
      const empName = employees.find((e) => e.id === employeeId)?.name || employeeId;
      await appendAudit(
        'M2 Dienstplanung',
        `Dienst geändert: ${empName} am ${date} -> ${newCode}`,
        updated.shortNotice ? 'Kurzfristige Änderung (<72h) markiert (M2-R08)' : 'Regelkonform'
      );
      showToast('success', `Dienst für ${empName} (${date}) auf ${SHIFT_META[newCode].label} gesetzt.`);
    } catch (e) {
      console.warn(e);
    }
  };

  // Toggle lock/fix on a shift cell (M2-R03)
  const handleToggleFixShift = async (employeeId: string, date: string) => {
    const id = `${date}_${employeeId}`;
    const existing = shifts.find((s) => s.id === id);
    if (!existing) return;
    const updated = { ...existing, fixed: !existing.fixed };
    setShifts((prev) => prev.map((s) => (s.id === id ? updated : s)));
    try {
      await updateDoc(getSharedDoc('shifts', id), { fixed: updated.fixed });
      showToast('info', updated.fixed ? 'Schicht als fixiert markiert (M2-R03).' : 'Fixierung aufgehoben.');
    } catch (e) {
      console.warn(e);
    }
  };

  // Apply AI Scenario to February 2027
  const handleApplyAiScenario = async () => {
    const scenarioConfig = {
      ausgewogen: {
        name: 'Ausgewogen (empfohlen)',
        quality: 87,
        coverage: 100,
        violations: 0,
        wishPct: 86,
        fairness: 83,
        avgFrs: 33,
        maxFrs: 48,
      },
      praeferenz: {
        name: 'Präferenzorientiert',
        quality: 84,
        coverage: 99,
        violations: 0,
        wishPct: 92,
        fairness: 68,
        avgFrs: 32,
        maxFrs: 53,
      },
      erholung: {
        name: 'Erholungsorientiert',
        quality: 86,
        coverage: 100,
        violations: 0,
        wishPct: 84,
        fairness: 81,
        avgFrs: 32,
        maxFrs: 45,
      },
    }[selectedScenario];

    // Modify unlocked February shifts deterministically according to scenario
    const updatedFebShifts: ShiftAssignment[] = [];
    const newShifts = shifts.map((s) => {
      if (s.month !== '2027-02' || s.fixed) return s;
      const emp = employees.find((e) => e.id === s.employeeId);
      const day = parseInt(s.date.split('-')[2], 10);
      let nextCode = s.code;

      if (selectedScenario === 'praeferenz' && emp && emp.shiftPreference !== 'Flexibel' && s.code !== 'Frei') {
        if (!(emp.shiftPreference === 'N' && emp.restrictions.length > 0)) {
          nextCode = emp.shiftPreference;
        }
      } else if (selectedScenario === 'erholung') {
        // Eliminate any backwards rotation and cap consecutive blocks
        if (day % 6 === 0) nextCode = 'Frei';
      } else {
        // Ausgewogen: ensure 4F/3S/2N balance
        const idx = employees.findIndex((e) => e.id === s.employeeId);
        const mod = (day + idx) % 7;
        nextCode = mod < 2 ? 'F' : mod < 4 ? 'S' : mod === 4 && emp?.restrictions.length === 0 ? 'N' : 'Frei';
      }

      const upd: ShiftAssignment = {
        ...s,
        code: nextCode,
        reason: `KI-Optimierung (${scenarioConfig.name}) · 0 Verstöße`,
        updatedBy: `KI-Kern (${getActorSignature()})`,
        updatedAt: SIMULATED_NOW,
      };
      updatedFebShifts.push(upd);
      return upd;
    });

    setShifts(newShifts);
    const updatedPlan: PlanVersion = {
      id: 'plan-2027-02',
      month: '2027-02',
      version: 'v0.4 (KI-Optimiert)',
      status: 'Entwurf',
      qualityScore: scenarioConfig.quality,
      coveragePct: scenarioConfig.coverage,
      hardViolations: scenarioConfig.violations,
      wishFulfillmentPct: scenarioConfig.wishPct,
      fairnessScore: scenarioConfig.fairness,
      avgFrs: scenarioConfig.avgFrs,
      maxFrs: scenarioConfig.maxFrs,
      scenarioName: scenarioConfig.name,
    };
    setPlans((prev) => prev.map((p) => (p.month === '2027-02' ? updatedPlan : p)));
    setShowAiGeneratorModal(false);
    setPlanMonth('2027-02');

    try {
      await setDoc(getSharedDoc('plans', updatedPlan.id), updatedPlan);
      for (let i = 0; i < updatedFebShifts.length; i += 400) {
        const b = writeBatch(db);
        updatedFebShifts.slice(i, i + 400).forEach((sh) => b.set(getSharedDoc('shifts', sh.id), sh));
        await b.commit();
      }
      await appendAudit(
        'M2 KI-Dienstplanung',
        `Szenario "${scenarioConfig.name}" auf Februar 2027 angewendet`,
        `Planqualität: ${scenarioConfig.quality}/100 · Wunscherfüllung: ${scenarioConfig.wishPct}% · Fairness: ${scenarioConfig.fairness}/100`
      );
      showToast('success', `Szenario "${scenarioConfig.name}" erfolgreich auf Februar 2027 angewendet!`);
    } catch (e) {
      console.warn(e);
    }
  };

  // Publish Plan (M2-R01)
  const handlePublishPlan = async () => {
    const activePlan = plans.find((p) => p.month === planMonth);
    if (!activePlan) return;
    if (activePlan.hardViolations > 0) {
      showToast('error', 'Freigabe blockiert (M2-R01): Es liegen noch harte Regelverstöße vor!');
      return;
    }
    const published: PlanVersion = {
      ...activePlan,
      version: activePlan.month === '2027-02' ? 'v1.0 (Veröffentlicht)' : 'v1.1 (Aktualisiert)',
      status: 'Veröffentlicht',
      publishedAt: SIMULATED_NOW,
      publishedBy: getActorSignature(),
    };
    setPlans((prev) => prev.map((p) => (p.id === published.id ? published : p)));
    try {
      await setDoc(getSharedDoc('plans', published.id), published);
      await appendAudit(
        'M2 Dienstplanung',
        `Dienstplan ${planMonth === '2027-01' ? 'Januar' : 'Februar'} 2027 freigegeben & veröffentlicht`,
        `Version ${published.version} · Freigegeben durch ${getActorSignature()}`
      );
      await pushNotification(
        'Planänderung',
        `Dienstplan ${planMonth === '2027-01' ? 'Januar' : 'Februar'} 2027 veröffentlicht`,
        `Der verbindliche Dienstplan (${published.version}) wurde von ${getActorSignature()} freigegeben und auf Schichtwerk Mobile bereitgestellt.`,
        'Schichtwerk: Ihr neuer Dienstplan wurde veröffentlicht.',
        true
      );
      showToast('success', 'Dienstplan veröffentlicht! Alle Mitarbeitenden wurden über Schichtwerk Mobile benachrichtigt.');
    } catch (e) {
      console.warn(e);
    }
  };

  // M1: Update Employee Contract FTE (triggers conflict check on published plans M1-R05)
  const handleUpdateEmployeeFte = async (emp: Employee, newFte: number) => {
    const newSoll = calculateSollHours(newFte, emp.weeklyHoursBase, emp.workDaysPerWeek, 21);
    const updatedEmp: Employee = {
      ...emp,
      fte: newFte,
      sollHoursJan: newSoll,
      saldoHours: Math.round((emp.istHoursJan - newSoll) * 10) / 10,
    };
    setEmployees((prev) => prev.map((e) => (e.id === emp.id ? updatedEmp : e)));
    try {
      await setDoc(getSharedDoc('employees', emp.id), updatedEmp);
      await appendAudit(
        'M1 Mitarbeitende & Verträge',
        `Vertragsumfang geändert: ${emp.name} (${Math.round(emp.fte * 100)}% -> ${Math.round(newFte * 100)}%)`,
        `Neues Monats-Soll: ${newSoll} Std. · Konfliktprüfung auf veröffentlichtem Plan Januar 2027 durchgeführt (M1-R05).`
      );
      if (newFte < emp.fte) {
        showToast(
          'info',
          `VK auf ${Math.round(newFte * 100)}% angepasst. Konfliktprüfung (M1-R05): Geplante Stunden übersteigen neues Soll um ${(
            emp.istHoursJan - newSoll
          ).toFixed(1)} Std.`
        );
      } else {
        showToast('success', `Vertragsumfang für ${emp.name} auf ${Math.round(newFte * 100)}% gespeichert.`);
      }
    } catch (e) {
      console.warn(e);
    }
  };

  // M1: Add New Employee
  const handleCreateEmployee = async () => {
    if (!newEmpForm.name.trim()) return;
    const id = `emp-${Date.now()}`;
    const persNr = `4B-${121 + employees.length}`;
    const soll = calculateSollHours(newEmpForm.fte);
    const created: Employee = {
      id,
      persNr,
      name: newEmpForm.name.trim(),
      role: newEmpForm.role,
      station: '4B Kardiologie',
      fte: newEmpForm.fte,
      weeklyHoursBase: 38.5,
      workDaysPerWeek: 5,
      sollHoursJan: soll,
      istHoursJan: 0,
      saldoHours: 0,
      vacationTotal: 30,
      vacationUsed: 0,
      vacationPlanned: 0,
      qualifications: [{ name: 'Exam. Pflegefachperson', validUntil: 'Unbefristet', status: 'valid' }],
      restrictions: [],
      shiftPreference: newEmpForm.shiftPreference,
      frsScore: 20,
      frsHistory: [20, 20, 20, 20, 20, 20],
      frsFactors: { backwardsRotations: 0, consecutiveNights: 0, shortRecoveryAfterNight: 0, cumulativeWorkload: 20 },
      wishStats: { submitted: 0, fulfilled: 0, weight: 1.0 },
      active: true,
    };
    setEmployees((prev) => [...prev, created]);
    setShowNewEmpModal(false);
    setNewEmpForm({ name: '', role: 'Pflegefachperson', fte: 1.0, shiftPreference: 'Flexibel' });
    try {
      await setDoc(getSharedDoc('employees', id), created);
      await appendAudit('M1 Mitarbeitende & Verträge', `Neuer Mitarbeitender angelegt: ${created.name} (${persNr})`);
      showToast('success', `${created.name} erfolgreich angelegt.`);
    } catch (e) {
      console.warn(e);
    }
  };

  // M3: Fulfill or Reject Wish
  const handleWishDecision = async (
    wish: WishItem,
    decision: 'Erfüllt' | 'Abgelehnt',
    reason?: WishItem['rejectionReason']
  ) => {
    const updated: WishItem = {
      ...wish,
      status: decision,
      rejectionReason: decision === 'Abgelehnt' ? reason : undefined,
    };
    setWishes((prev) => prev.map((w) => (w.id === wish.id ? updated : w)));
    setRejectWishModal(null);

    // If fulfilled, update roster cell too
    if (decision === 'Erfüllt') {
      const targetCode: ShiftCode =
        wish.type === 'Wunschfrei'
          ? 'Frei'
          : wish.type === 'Schichtwunsch (F)'
          ? 'F'
          : wish.type === 'Schichtwunsch (S)'
          ? 'S'
          : 'N';
      const shiftId = `${wish.date}_${wish.employeeId}`;
      const existingShift = shifts.find((s) => s.id === shiftId);
      if (existingShift) {
        const updShift = {
          ...existingShift,
          code: targetCode,
          fixed: true,
          reason: `Erfüllter Wunsch (${wish.type})`,
        };
        setShifts((prev) => prev.map((s) => (s.id === shiftId ? updShift : s)));
        try {
          await setDoc(getSharedDoc('shifts', shiftId), updShift);
        } catch (e) {
          console.warn(e);
        }
      }
    }

    try {
      await setDoc(getSharedDoc('wishes', wish.id), updated);
      await appendAudit(
        'M3 Präferenzen & Wunschfrei',
        `Wunsch ${decision}: ${wish.employeeName} (${wish.date})`,
        decision === 'Abgelehnt' ? `Begründung: ${reason}` : 'In Dienstplan übernommen'
      );
      showToast('success', `Wunsch von ${wish.employeeName} als "${decision}" verbucht.`);
    } catch (e) {
      console.warn(e);
    }
  };

  // M5: Report Absence & Automatically Create Open Replacement Case in M6
  const handleCreateAbsence = async () => {
    const emp = employees.find((e) => e.id === absenceForm.employeeId);
    if (!emp) return;
    const id = `abs-${Date.now()}`;
    const affected: string[] = [];

    // Mark shifts on startDate & endDate as K (Abwesend) and spawn replacement case
    const datesToMark =
      absenceForm.startDate === absenceForm.endDate
        ? [absenceForm.startDate]
        : [absenceForm.startDate, absenceForm.endDate];

    const newReplCases: ReplacementCase[] = [];

    for (const dt of datesToMark) {
      const shId = `${dt}_${emp.id}`;
      const existingSh = shifts.find((s) => s.id === shId);
      const prevCode = existingSh?.code || 'F';
      if (prevCode === 'F' || prevCode === 'S' || prevCode === 'N') {
        affected.push(`${dt} (${SHIFT_META[prevCode].label})`);
        const replId = `ers-${Date.now()}-${dt}`;
        newReplCases.push({
          id: replId,
          date: dt,
          shiftCode: prevCode,
          station: '4B Kardiologie',
          triggerReason: `${absenceForm.category} (${emp.name})`,
          urgency: dt === TODAY_ISO ? 'Kritisch (<24h)' : 'Hoch (<72h)',
          status: 'Offen',
          createdAt: SIMULATED_NOW,
          candidates: [
            {
              employeeId: 'emp-11',
              name: 'Sophie Roth',
              qualification: 'Exam. Pflegefachperson',
              score: 90,
              restHours: 24,
              quarterAssignments: 0,
              saldoHours: 5.5,
              frsScore: 19,
              wave: 1,
              requestStatus: 'Bereit',
              eligible: true,
            },
            {
              employeeId: 'emp-15',
              name: 'Clara Kraus',
              qualification: 'Exam. Pflegefachperson',
              score: 83,
              restHours: 16,
              quarterAssignments: 1,
              saldoHours: 3.4,
              frsScore: 28,
              wave: 1,
              requestStatus: 'Bereit',
              eligible: true,
            },
          ],
        });
      }
      if (existingSh) {
        const updSh: ShiftAssignment = {
          ...existingSh,
          code: 'K',
          shortNotice: true,
          reason: `${absenceForm.category} (ohne Diagnose gespeichert · M5-R01)`,
        };
        setShifts((prev) => prev.map((s) => (s.id === shId ? updSh : s)));
        try {
          await setDoc(getSharedDoc('shifts', shId), updSh);
        } catch (e) {
          console.warn(e);
        }
      }
    }

    const newAbs: AbsenceRecord = {
      id,
      employeeId: emp.id,
      employeeName: emp.name,
      category: absenceForm.category,
      startDate: absenceForm.startDate,
      endDate: absenceForm.endDate,
      status: 'Bestätigt',
      reportedVia: 'Telefon (stellv. erfasst)',
      reportedAt: SIMULATED_NOW,
      affectedShifts: affected.length > 0 ? affected : [`${absenceForm.startDate} (Frei)`],
    };

    setAbsences((prev) => [newAbs, ...prev]);
    if (newReplCases.length > 0) {
      setReplacements((prev) => [...newReplCases, ...prev]);
    }
    setShowNewAbsenceModal(false);

    try {
      await setDoc(getSharedDoc('absences', id), newAbs);
      for (const rc of newReplCases) {
        await setDoc(getSharedDoc('replacements', rc.id), rc);
      }
      await appendAudit(
        'M5 Krankmeldungen',
        `Abwesenheit erfasst: ${emp.name} (${absenceForm.category})`,
        `Keine Gesundheitsdaten gespeichert (M5-R01) · ${newReplCases.length} Ersatzfall/fälle in M6 erzeugt.`
      );
      showToast(
        'success',
        `Abwesenheit für ${emp.name} erfasst. ${newReplCases.length} offene Ersatzfälle automatisch in M6 angelegt.`
      );
    } catch (e) {
      console.warn(e);
    }
  };

  // M6: Send Wave 1/2 Requests, Simulate Candidate Acceptance, and Final Assignment
  const handleSendReplacementWave = async (caseItem: ReplacementCase, wave: 1 | 2) => {
    const updated: ReplacementCase = {
      ...caseItem,
      status: 'Anfragen aktiv',
      candidates: caseItem.candidates.map((c) =>
        c.wave === wave && c.requestStatus === 'Bereit' ? { ...c, requestStatus: 'Angefragt' } : c
      ),
    };
    setReplacements((prev) => prev.map((r) => (r.id === caseItem.id ? updated : r)));
    try {
      await setDoc(getSharedDoc('replacements', caseItem.id), updated);
      await appendAudit(
        'M6 Ersatzmanagement',
        `Ersatzanfragen Welle ${wave} versendet (${caseItem.date} ${caseItem.shiftCode})`,
        'Push-Benachrichtigung an Schichtwerk Mobile ausgelöst.'
      );
      showToast('success', `Anfragen Welle ${wave} an Schichtwerk Mobile gesendet.`);
    } catch (e) {
      console.warn(e);
    }
  };

  const handleSimulateCandidateReply = async (
    caseItem: ReplacementCase,
    candidateId: string,
    reply: 'Zugesagt' | 'Abgelehnt'
  ) => {
    const updated: ReplacementCase = {
      ...caseItem,
      status: reply === 'Zugesagt' ? 'Zusage vorliegend' : caseItem.status,
      candidates: caseItem.candidates.map((c) =>
        c.employeeId === candidateId ? { ...c, requestStatus: reply } : c
      ),
    };
    setReplacements((prev) => prev.map((r) => (r.id === caseItem.id ? updated : r)));
    try {
      await setDoc(getSharedDoc('replacements', caseItem.id), updated);
      const candName = caseItem.candidates.find((c) => c.employeeId === candidateId)?.name || candidateId;
      await appendAudit(
        'M6 Ersatzmanagement',
        `Rückmeldung aus Mobile: ${candName} -> ${reply}`,
        reply === 'Abgelehnt' ? 'Ablehnung ohne Ranking-Malus protokolliert (M6-R02).' : 'Bereit zur finalen Zuteilung.'
      );
      showToast(
        reply === 'Zugesagt' ? 'success' : 'info',
        `${candName} hat ${reply === 'Zugesagt' ? 'zugesagt! Jetzt final zuteilen.' : 'abgelehnt (kein Ranking-Malus M6-R02).'}`
      );
    } catch (e) {
      console.warn(e);
    }
  };

  const handleConfirmReplacementAssignment = async (
    caseItem: ReplacementCase,
    candidate: ReplacementCandidate,
    confirmedHighFrs = false
  ) => {
    // M6-R08: High FRS (>60) requires explicit confirmation, never auto-exclusion
    if (candidate.frsScore > 60 && !confirmedHighFrs) {
      setHighFrsConfirmModal({ caseId: caseItem.id, candidate });
      return;
    }

    const updatedCase: ReplacementCase = {
      ...caseItem,
      status: 'Besetzt',
      assignedEmployeeId: candidate.employeeId,
      assignedEmployeeName: candidate.name,
    };
    setReplacements((prev) => prev.map((r) => (r.id === caseItem.id ? updatedCase : r)));
    setHighFrsConfirmModal(null);

    // Update M2 roster cell
    const shiftId = `${caseItem.date}_${candidate.employeeId}`;
    const existingShift = shifts.find((s) => s.id === shiftId);
    const updatedShift: ShiftAssignment = {
      id: shiftId,
      date: caseItem.date,
      month: caseItem.date.slice(0, 7) as '2027-01' | '2027-02',
      employeeId: candidate.employeeId,
      station: caseItem.station,
      code: caseItem.shiftCode,
      fixed: true,
      shortNotice: true,
      reason: `Ersatzeinsatz bestätigt (${caseItem.triggerReason}) durch ${getActorSignature()}`,
      updatedBy: getActorSignature(),
      updatedAt: SIMULATED_NOW,
    };
    setShifts((prev) => prev.map((s) => (s.id === shiftId ? updatedShift : s)));

    try {
      await setDoc(getSharedDoc('replacements', caseItem.id), updatedCase);
      await setDoc(getSharedDoc('shifts', shiftId), updatedShift);
      await appendAudit(
        'M6 Ersatzmanagement',
        `Ersatzeinsatz zugeteilt: ${candidate.name} für ${caseItem.date} (${caseItem.shiftCode})`,
        confirmedHighFrs
          ? `Belastungshinweis (FRS ${candidate.frsScore}) explizit bestätigt (M6-R08).`
          : `Eignungswert ${candidate.score}/100 · Dienstplan M2 aktualisiert.`
      );
      await pushNotification(
        'Ersatz',
        `Ersatzdienst ${caseItem.date} (${SHIFT_META[caseItem.shiftCode].label}) bestätigt`,
        `${candidate.name} wurde verbindlich eingeteilt. Dienstplan wurde aktualisiert.`,
        'Schichtwerk: Ihr Ersatzeinsatz wurde bestätigt.',
        true
      );
      showToast('success', `${candidate.name} verbindlich eingeteilt & im Dienstplan M2 aktualisiert!`);
    } catch (e) {
      console.warn(e);
    }
  };

  // M7: Approve or Reject Vacation Request
  const handleVacationDecision = async (
    vac: VacationRequest,
    decision: 'Genehmigt' | 'Abgelehnt',
    reason?: string
  ) => {
    const updated: VacationRequest = {
      ...vac,
      status: decision,
      rejectionReason: decision === 'Abgelehnt' ? reason : undefined,
    };
    setVacations((prev) => prev.map((v) => (v.id === vac.id ? updated : v)));
    setRejectVacModal(null);

    if (decision === 'Genehmigt') {
      // Deduct vacation days & update February roster if dates fall in Feb 2027
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === vac.employeeId ? { ...e, vacationPlanned: e.vacationPlanned + vac.days } : e
        )
      );
      const startD = parseInt(vac.startDate.split('-')[2], 10);
      const endD = parseInt(vac.endDate.split('-')[2], 10);
      const monthP = vac.startDate.slice(0, 7);
      if (monthP === '2027-01' || monthP === '2027-02') {
        const updatedShiftList: ShiftAssignment[] = [];
        setShifts((prev) =>
          prev.map((s) => {
            const dNum = parseInt(s.date.split('-')[2], 10);
            if (s.employeeId === vac.employeeId && s.month === monthP && dNum >= startD && dNum <= endD) {
              const u: ShiftAssignment = {
                ...s,
                code: 'U',
                fixed: true,
                reason: `Genehmigter Urlaub (${vac.startDate} – ${vac.endDate})`,
              };
              updatedShiftList.push(u);
              return u;
            }
            return s;
          })
        );
        try {
          for (const us of updatedShiftList) {
            await setDoc(getSharedDoc('shifts', us.id), us);
          }
        } catch (e) {
          console.warn(e);
        }
      }
    }

    try {
      await setDoc(getSharedDoc('vacations', vac.id), updated);
      await appendAudit(
        'M7 Urlaubsplanung',
        `Urlaubsantrag ${decision}: ${vac.employeeName} (${vac.startDate} – ${vac.endDate})`,
        decision === 'Abgelehnt' ? `Katalog-Begründung (M7-R04): ${reason}` : `${vac.days} Tage verbucht.`
      );
      showToast('success', `Urlaubsantrag von ${vac.employeeName} wurde ${decision.toLowerCase()}.`);
    } catch (e) {
      console.warn(e);
    }
  };

  // M9: Approve or Reject Shift Swap
  const handleSwapDecision = async (swap: SwapRequest, decision: 'Genehmigt' | 'Abgelehnt') => {
    const updated: SwapRequest = { ...swap, status: decision };
    setSwaps((prev) => prev.map((s) => (s.id === swap.id ? updated : s)));

    if (decision === 'Genehmigt') {
      const id1 = `${swap.date}_${swap.requesterId}`;
      const id2 = `${swap.date}_${swap.targetId}`;
      setShifts((prev) =>
        prev.map((s) => {
          if (s.id === id1) {
            return {
              ...s,
              code: swap.targetShift,
              reason: `Genehmigter Diensttausch mit ${swap.targetName}`,
            };
          }
          if (s.id === id2) {
            return {
              ...s,
              code: swap.requesterShift,
              reason: `Genehmigter Diensttausch mit ${swap.requesterName}`,
            };
          }
          return s;
        })
      );
      try {
        await updateDoc(getSharedDoc('shifts', id1), { code: swap.targetShift });
        await updateDoc(getSharedDoc('shifts', id2), { code: swap.requesterShift });
      } catch (e) {
        console.warn(e);
      }
    }

    try {
      await setDoc(getSharedDoc('swaps', swap.id), updated);
      await appendAudit(
        'M9 Diensttausch',
        `Diensttausch ${decision}: ${swap.requesterName} ↔ ${swap.targetName} (${swap.date})`
      );
      showToast('success', `Diensttausch ${decision.toLowerCase()} und im Dienstplan aktualisiert.`);
    } catch (e) {
      console.warn(e);
    }
  };

  // M10: Real File Export (CSV / Excel-CSV / Printable HTML Report) + Mandatory Audit Log (M10-R04)
  const handleExportReport = async (format: 'CSV' | 'XLSX' | 'PDF') => {
    const rows = [
      ['Kennzahl / Bereich', 'Station 4B Kardiologie', 'Station 3A', 'Station 5C', 'ITS', 'Zeitraum'],
      ['Planqualität (0-100)', '81', '84', '78', '86', 'Januar 2027'],
      ['Wunscherfüllungsquote (%)', '84%', '82%', '79%', '85%', 'Januar 2027'],
      ['Fairness-Index (Gini-basiert)', '82/100', '85/100', '80/100', '84/100', 'Januar 2027'],
      ['Aggregierter FRS-Durchschnitt (n>=5)', '34', '31', '38', '41', 'KW 02/2027'],
      ['Kurzfristige Änderungen (<72h)', '3,2%', '2,8%', '4,1%', '2,5%', 'Januar 2027'],
    ];

    const csvContent = '\uFEFF' + rows.map((r) => r.join(';')).join('\n');
    const mime =
      format === 'PDF'
        ? 'text/plain;charset=utf-8'
        : format === 'XLSX'
        ? 'application/vnd.ms-excel;charset=utf-8'
        : 'text/csv;charset=utf-8';
    const ext = format === 'PDF' ? 'txt' : format === 'XLSX' ? 'xls' : 'csv';
    const blob = new Blob([csvContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Schichtwerk_Bericht_${m10Tab}_2027-01-13.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    await appendAudit(
      'M10 Berichte & Analytics',
      `Berichtsexport (${format}) durchgeführt`,
      `Tab: ${m10Tab} · Exportiert durch ${getActorSignature()} (M10-R04 Pflichtprotokollierung)`
    );
    showToast('success', `${format}-Bericht heruntergeladen und im Audit-Log (M10-R04) protokolliert.`);
  };

  // ============================================================================
  // NAVIGATION ITEMS CONFIGURATION
  // ============================================================================
  const navItems = [
    { id: 'dashboard', label: 'Übersicht', icon: LayoutDashboard, badge: null },
    { id: 'm1', label: 'M1 · Mitarbeitende', icon: Users, badge: null },
    { id: 'm2', label: 'M2 · KI-Dienstplanung', icon: Calendar, badge: 'Jan / Feb' },
    { id: 'm3', label: 'M3 · Wunschfrei', icon: Heart, badge: openWishesCount || null },
    { id: 'm4', label: 'M4 · Fatigue-Monitor', icon: Activity, badge: permissions.canViewIndividualFrs ? highFrsCount || null : null },
    { id: 'm5', label: 'M5 · Krankmeldungen', icon: Thermometer, badge: activeAbsencesCount || null },
    { id: 'm6', label: 'M6 · Ersatzmanagement', icon: UserCheck, badge: openReplacementsCount || null },
    { id: 'm7', label: 'M7 · Urlaubsplanung', icon: Palmtree, badge: openVacationsCount || null },
    { id: 'm8', label: 'M8 · Benachrichtigungen', icon: Bell, badge: unreadNotifCount || null },
    { id: 'm9', label: 'M9 · Diensttausch', icon: ArrowLeftRight, badge: swaps.filter((s) => s.status === 'Prüfung Leitung').length || null },
    { id: 'm10', label: 'M10 · Berichte', icon: BarChart3, badge: null },
    { id: 'compliance', label: 'Regeln & Compliance', icon: ShieldCheck, badge: settings.rulesetVersion },
  ];

  // ============================================================================
  // ROLE SWITCHER LOGIN SCREEN (Instant 1-Click Role Selection)
  // ============================================================================
  if (!currentUser || showRoleSwitcher) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] flex flex-col justify-between text-slate-900">
        {/* Prominent Demo Disclaimer Banner */}
        <div className="bg-[#0B1F3A] text-slate-100 px-4 py-2.5 text-xs sm:text-sm border-b border-slate-700 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 font-semibold text-xs">
              DEMO-UMGEBUNG
            </span>
            <span>
              Beispieldaten – keine realen Mitarbeiterdaten · Prototyp – persönliche, unabhängige Projektinitiative von{' '}
              <strong>Adam Marzouki</strong> (kein zertifiziertes Medizinprodukt / kein Produktivsystem).
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full ${
                  syncStatus === 'live' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              {syncStatus === 'live' ? 'Firebase Live-Sync aktiv' : 'Lokaler Demo-Modus'}
            </span>
            <span>{SIMULATED_NOW}</span>
          </div>
        </div>

        {/* Main Login & Role Selector */}
        <div className="max-w-6xl w-full mx-auto px-4 py-8 sm:py-12">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] flex items-center justify-center text-teal-400 shadow-sm">
                  <Calendar className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B1F3A]">
                    Schichtwerk <span className="text-teal-600 font-semibold">Web</span>
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-500">
                    Klinikum Musterstadt (Demo) · KI-gestützte Dienstplanung, Ausfallmanagement & Prävention
                  </p>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {currentUser && (
                <button
                  onClick={() => setShowRoleSwitcher(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
                >
                  Zurück zur aktuellen Sitzung ({currentUser.name})
                </button>
              )}
              <button
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                <RefreshCw className="w-4 h-4 text-teal-600" />
                Demo zurücksetzen
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 mb-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-slate-900">
                  Rollenbasierter Demo-Zugang (Anhang A · Berechtigungsmatrix)
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Wählen Sie eine Rolle, um Berechtigungen, Datenschutz-Sichten und Workflows live zu erleben. Alle
                  Änderungen synchronisieren sofort mit <strong>Schichtwerk Mobile</strong>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {DEMO_USERS.map((u) => (
                <button
                  key={u.id}
                  onClick={() => {
                    setCurrentUser(u);
                    setShowRoleSwitcher(false);
                    setActiveNav('dashboard');
                  }}
                  className="group text-left bg-white hover:bg-slate-50/90 border border-slate-200 hover:border-teal-500 rounded-xl p-4 transition-all shadow-xs hover:shadow-md flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold text-white ${u.badgeColor}`}
                      >
                        {u.roleLabel}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-teal-600 group-hover:translate-x-0.5 transition-transform" />
                    </div>
                    <div className="font-bold text-slate-900 text-base">{u.name}</div>
                    <div className="text-xs font-medium text-teal-700 mb-2">{u.title}</div>
                    <p className="text-xs text-slate-600 leading-relaxed">{u.description}</p>
                  </div>
                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Bereich: {u.station}</span>
                    <span className="text-teal-600 font-semibold group-hover:underline">Anmelden →</span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="bg-white border-t border-slate-200 px-6 py-3 text-xs text-slate-500 text-center">
          Beispieldaten – keine realen Mitarbeiterdaten · Prototyp – persönliche, unabhängige Projektinitiative von Adam
          Marzouki (kein zertifiziertes Medizinprodukt / kein Produktivsystem).
        </footer>
      </div>
    );
  }

  // ============================================================================
  // AUTHENTICATED MAIN WORKSPACE LAYOUT
  // ============================================================================
  const selectedEmp = employees.find((e) => e.id === selectedEmpId) || null;
  const activePlanObj = plans.find((p) => p.month === planMonth) || plans[0];
  const activeReplacement = replacements.find((r) => r.id === selectedReplacementId) || replacements[0];

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex flex-col">
      {/* Top Demo Disclaimer Banner */}
      <div className="bg-[#0B1F3A] text-slate-200 px-4 py-1.5 text-[11px] sm:text-xs border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 truncate">
          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 font-semibold text-[10px]">
            PROTOTYP / DEMO
          </span>
          <span className="truncate">
            Beispieldaten – keine realen Mitarbeiterdaten · Prototyp – persönliche, unabhängige Projektinitiative von{' '}
            <strong>Adam Marzouki</strong> (kein zertifiziertes Medizinprodukt / kein Produktivsystem).
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {syncStatus === 'live' ? 'Live-Sync Web ↔ Mobile' : 'Demo-Speicher'}
          </span>
        </div>
      </div>

      {/* Global Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md bg-white border border-slate-200 shadow-xl rounded-xl p-4 flex items-start gap-3 animate-fade-in">
          {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />}
          {toast.type === 'error' && <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />}
          {toast.type === 'info' && <Info className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" />}
          <div className="text-xs sm:text-sm text-slate-800 font-medium flex-1">{toast.message}</div>
          <button onClick={() => setToast(null)} className="text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="flex flex-1 min-h-0">
        {/* LEFT DEEP NAVY SIDEBAR */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#0B1F3A] text-slate-100 flex flex-col transition-transform lg:static lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          {/* Brand Header */}
          <div className="p-4 border-b border-slate-800/90 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0F2942] border border-teal-500/30 flex items-center justify-center text-teal-400">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-base tracking-tight text-white">
                  Schichtwerk <span className="text-teal-400">Web</span>
                </div>
                <div className="text-[11px] text-slate-400">Klinikum Musterstadt</div>
              </div>
            </div>
            <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Station & Simulated Clock Card */}
          <div className="mx-3 mt-3 p-3 rounded-lg bg-[#0F2942] border border-slate-700/60 text-xs">
            <div className="flex items-center justify-between text-teal-300 font-semibold mb-1">
              <span>{currentUser.station}</span>
              <span className="px-1.5 py-0.2 rounded bg-teal-500/20 text-[10px]">AKTIV</span>
            </div>
            <div className="flex items-center gap-1.5 text-slate-300 text-[11px]">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>{SIMULATED_NOW}</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-[#0D9488] text-white shadow-xs'
                      : 'text-slate-300 hover:bg-[#0F2942] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== null && (
                    <span
                      className={`ml-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-[#0F2942] text-teal-300 border border-slate-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom User & Role Switcher */}
          <div className="p-3 border-t border-slate-800 bg-[#08172B]">
            <div className="flex items-center gap-2.5 mb-2.5">
              <div
                className={`w-8 h-8 rounded-full ${currentUser.badgeColor} flex items-center justify-center text-white text-xs font-bold shrink-0`}
              >
                {currentUser.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .slice(0, 2)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-white truncate">
                  {currentUser.name} {currentUser.role === 'stellv_stationsleitung' && '(i. V.)'}
                </div>
                <div className="text-[11px] text-teal-300 truncate">{currentUser.roleLabel}</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => setShowRoleSwitcher(true)}
                className="px-2 py-1.5 rounded bg-[#0F2942] hover:bg-slate-800 text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1 border border-slate-700"
              >
                <Users className="w-3 h-3 text-teal-400" />
                Rolle wechseln
              </button>
              <button
                onClick={handleResetDemo}
                className="px-2 py-1.5 rounded bg-[#0F2942] hover:bg-slate-800 text-[11px] font-medium text-slate-200 flex items-center justify-center gap-1 border border-slate-700"
              >
                <RefreshCw className="w-3 h-3 text-amber-400" />
                Demo Reset
              </button>
            </div>
          </div>
        </aside>

        {/* MAIN CONTENT AREA */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Top Bar */}
          <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4 sticky top-0 z-20">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base sm:text-lg font-bold text-slate-900">
                    {navItems.find((n) => n.id === activeNav)?.label || 'Übersicht'}
                  </h1>
                  {currentUser.role === 'stellv_stationsleitung' && (
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold">
                      Vertretungsmodus (i. V.)
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 hidden sm:block">
                  Klinikum Musterstadt · {currentUser.title} · Regelwerk {settings.rulesetVersion} ({settings.rulesetStatus})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {permissions.isMultiStationExecutive && (
                <select
                  value={selectedStationFilter}
                  onChange={(e) => setSelectedStationFilter(e.target.value)}
                  className="text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-slate-700"
                >
                  <option value="Alle">Alle 4 Stationen</option>
                  <option value="4B Kardiologie">Station 4B Kardiologie</option>
                  <option value="3A Gastroenterologie">Station 3A Gastroenterologie</option>
                  <option value="5C Allgemeinchirurgie">Station 5C Allgemeinchirurgie</option>
                  <option value="ITS Operative Intensiv">ITS Operative Intensiv</option>
                </select>
              )}

              <button
                onClick={() => setActiveNav('m8')}
                className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600"
                title="Benachrichtigungen"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setShowRoleSwitcher(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 border border-slate-200"
              >
                <span className={`w-2 h-2 rounded-full ${currentUser.badgeColor}`} />
                <span className="hidden md:inline">{currentUser.roleLabel}</span>
                <span className="text-teal-700">Wechseln</span>
              </button>
            </div>
          </header>

          {/* DYNAMIC MODULE CANVAS */}
          <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-6">
            {/* ============================================================== */}
            {/* DASHBOARD / ÜBERSICHT (Role-adaptive: Station 4B vs PDL/Dir)   */}
            {/* ============================================================== */}
            {activeNav === 'dashboard' && (
              <div className="space-y-6">
                {/* Role-Specific Privacy Notice for PDL / Direktion / DSB / Admin */}
                {(permissions.isMultiStationExecutive || permissions.isPrivacyOfficer || currentUser.role === 'admin') && (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-start gap-3">
                    <ShieldCheck className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
                    <div className="text-xs sm:text-sm text-indigo-950">
                      <strong>Rollen- & Datenschutz-Durchsetzung aktiv ({currentUser.roleLabel}):</strong>{' '}
                      {permissions.isMultiStationExecutive &&
                        'Sie sehen die bereichsübergreifende Steuerung für 4 Stationen. Fatigue-Werte werden gemäß M4-R02 / M10-R01 ausschließlich aggregiert für Gruppen n ≥ 5 angezeigt.'}
                      {permissions.isPrivacyOfficer &&
                        'Sie haben vollständige Einsicht in Zugriffsprotokolle, Löschfristen und Auskunftsberichte – keinerlei Gesundheits- oder Krankheitsinhalte.'}
                      {currentUser.role === 'admin' &&
                        'Systemadministrations-Sicht aktiv: Vertrauliche Team-Präferenzen (M3-R07) und Abwesenheitsgründe sind technisch gesperrt.'}
                    </div>
                  </div>
                )}

                {/* 8 INTERACTIVE KPI CARDS */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <button
                    onClick={() => setActiveNav('m2')}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Besetzung heute (13.01.)</span>
                      <Users className="w-4 h-4 text-teal-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">
                      {todayStaffing.totalPresent}/{todayStaffing.totalTarget}
                    </div>
                    <div className="text-xs text-amber-600 font-medium mt-1">
                      Früh {todayStaffing.fCount}/4 · Spät {todayStaffing.sCount}/3 · Nacht {todayStaffing.nCount}/2
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setActiveNav('m2');
                      setPlanView('bedarf');
                    }}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Unterbesetzt (7 Tage)</span>
                      <AlertTriangle className="w-4 h-4 text-amber-500" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">{openReplacementsCount} Schichten</div>
                    <div className="text-xs text-slate-500 mt-1">13.01. F, 14.01. F, 15.01. F</div>
                  </button>

                  <button
                    onClick={() => setActiveNav('m5')}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Krankmeldungen aktiv</span>
                      <Thermometer className="w-4 h-4 text-rose-500" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">{activeAbsencesCount}</div>
                    <div className="text-xs text-rose-600 font-medium mt-1">Ohne Diagnose erfasst (M5-R01)</div>
                  </button>

                  <button
                    onClick={() => setActiveNav('m6')}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Ersatzfälle offen</span>
                      <UserCheck className="w-4 h-4 text-teal-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">{openReplacementsCount}</div>
                    <div className="text-xs text-teal-700 font-medium mt-1">Welle 1 Anfragen aktiv →</div>
                  </button>

                  <button
                    onClick={() => setActiveNav('m7')}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Urlaubsanträge offen</span>
                      <Palmtree className="w-4 h-4 text-emerald-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">{openVacationsCount}</div>
                    <div className="text-xs text-slate-500 mt-1">1 Überschneidung erkannt</div>
                  </button>

                  <button
                    onClick={() => setActiveNav('m4')}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Belastungshinweise (FRS &gt; 60)</span>
                      <Activity className="w-4 h-4 text-amber-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">
                      {permissions.canViewIndividualFrs ? `${highFrsCount} Person` : 'Ø 34 / 100'}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {permissions.canViewIndividualFrs
                        ? 'Präventionsindikator (M4-R03)'
                        : 'Aggregiert Station 4B (n=20)'}
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      setActiveNav('m2');
                      setPlanMonth('2027-01');
                    }}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Planqualität Jan. 2027</span>
                      <Award className="w-4 h-4 text-teal-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">
                      {plans.find((p) => p.month === '2027-01')?.qualityScore || 81}/100
                    </div>
                    <div className="text-xs text-emerald-600 font-medium mt-1">0 harte Regelverstöße</div>
                  </button>

                  <button
                    onClick={() => {
                      setActiveNav('m2');
                      setPlanMonth('2027-02');
                    }}
                    className="bg-white p-4 rounded-xl border border-slate-200 hover:border-teal-500 text-left transition-all shadow-xs"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span>Plan Februar 2027</span>
                      <Sparkles className="w-4 h-4 text-indigo-600" />
                    </div>
                    <div className="text-2xl font-bold text-slate-900">
                      {plans.find((p) => p.month === '2027-02')?.status || 'Entwurf'}
                    </div>
                    <div className="text-xs text-indigo-600 font-medium mt-1">
                      Qualität {plans.find((p) => p.month === '2027-02')?.qualityScore || 79}/100 · Optimieren →
                    </div>
                  </button>
                </div>

                {/* MULTI-STATION EXECUTIVE PANEL (PDL / Pflegedirektion) */}
                {permissions.isMultiStationExecutive && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">
                          Bereichsübersicht Klinikum Musterstadt (4 Stationen)
                        </h2>
                        <p className="text-xs text-slate-500">
                          Aggregierte Kennzahlen · Einzelpersonen-FRS ausgeblendet (Datenschutz M4-R02 / M10-R01)
                        </p>
                      </div>
                      <button
                        onClick={() => setSupportRequestStation('Station 4B Kardiologie')}
                        className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Stationsübergreifende Unterstützung anfragen
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2.5 px-3 font-semibold">Station</th>
                            <th className="py-2.5 px-3 font-semibold">Besetzung heute</th>
                            <th className="py-2.5 px-3 font-semibold">Offene Ersatzfälle</th>
                            <th className="py-2.5 px-3 font-semibold">Planqualität Jan.</th>
                            <th className="py-2.5 px-3 font-semibold">Ø Fatigue-Index (n ≥ 5)</th>
                            <th className="py-2.5 px-3 font-semibold">Status / Eskalation</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Aktion</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {[
                            {
                              st: '4B Kardiologie',
                              bes: `${todayStaffing.totalPresent}/9`,
                              ers: openReplacementsCount,
                              qual: '81/100',
                              frs: '34 (n=20)',
                              status: 'Stufe 1: Ersatz läuft',
                              warn: true,
                            },
                            {
                              st: '3A Gastroenterologie',
                              bes: '8/8',
                              ers: 0,
                              qual: '84/100',
                              frs: '31 (n=18)',
                              status: 'Stabil · 1 Springer frei',
                              warn: false,
                            },
                            {
                              st: '5C Allgemeinchirurgie',
                              bes: '8/9',
                              ers: 2,
                              qual: '78/100',
                              frs: '38 (n=22)',
                              status: 'Beobachtung',
                              warn: true,
                            },
                            {
                              st: 'ITS Operative Intensiv',
                              bes: '12/12',
                              ers: 0,
                              qual: '86/100',
                              frs: '41 (n=28)',
                              status: 'Stabil',
                              warn: false,
                            },
                          ].map((row) => (
                            <tr key={row.st} className="hover:bg-slate-50">
                              <td className="py-3 px-3 font-semibold text-slate-900">{row.st}</td>
                              <td className="py-3 px-3">{row.bes}</td>
                              <td className="py-3 px-3">{row.ers}</td>
                              <td className="py-3 px-3 font-medium">{row.qual}</td>
                              <td className="py-3 px-3">{row.frs}</td>
                              <td className="py-3 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                                    row.warn ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {row.status}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-right">
                                <button
                                  onClick={() => setSupportRequestStation(row.st)}
                                  className="text-teal-700 hover:underline font-semibold"
                                >
                                  Unterstützung anfragen
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* MIDDLE GRID: HEUTE IM DIENST + HANDLUNGSEMPFEHLUNGEN */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Heute im Dienst */}
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-base font-bold text-slate-900">Heute im Dienst</h2>
                        <p className="text-xs text-slate-500">Mi, 13.01.2027 · Station 4B Kardiologie</p>
                      </div>
                      <button
                        onClick={() => {
                          setActiveNav('m2');
                          setPlanView('tag');
                          setSelectedDayDetail('2027-01-13');
                        }}
                        className="text-xs font-semibold text-teal-700 hover:underline"
                      >
                        Tagesplan →
                      </button>
                    </div>

                    {/* Früh */}
                    <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px]">F</span>
                          Frühdienst (06:00–14:15)
                        </span>
                        <span
                          className={`text-xs font-bold ${
                            todayStaffing.fCount < todayStaffing.fTarget ? 'text-rose-600' : 'text-emerald-700'
                          }`}
                        >
                          {todayStaffing.fCount}/{todayStaffing.fTarget}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {todayStaffing.fStaff.map((name) => (
                          <span
                            key={name}
                            className="px-2 py-0.5 rounded-md bg-white border border-amber-200 text-xs font-medium text-slate-800"
                          >
                            {name}
                          </span>
                        ))}
                        {todayStaffing.fCount < todayStaffing.fTarget && (
                          <button
                            onClick={() => setActiveNav('m6')}
                            className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                          >
                            +1 Unbesetzt (Ersatz)
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Spät */}
                    <div className="p-3 rounded-lg bg-indigo-50/70 border border-indigo-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px]">S</span>
                          Spätdienst (13:45–22:00)
                        </span>
                        <span className="text-xs font-bold text-emerald-700">
                          {todayStaffing.sCount}/{todayStaffing.sTarget}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {todayStaffing.sStaff.map((name) => (
                          <span
                            key={name}
                            className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-xs font-medium text-slate-800"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Nacht */}
                    <div className="p-3 rounded-lg bg-blue-950/5 border border-blue-200">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-blue-900 text-white text-[10px]">N</span>
                          Nachtdienst (21:30–06:30)
                        </span>
                        <span className="text-xs font-bold text-emerald-700">
                          {todayStaffing.nCount}/{todayStaffing.nTarget}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {todayStaffing.nStaff.map((name) => (
                          <span
                            key={name}
                            className="px-2 py-0.5 rounded-md bg-white border border-blue-200 text-xs font-medium text-slate-800"
                          >
                            {name}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Prioritized Handlungsempfehlungen */}
                  <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h2 className="text-base font-bold text-slate-900">Priorisierte Handlungsempfehlungen</h2>
                          <p className="text-xs text-slate-500">
                            KI-gestützte Entscheidungshilfe – finale Entscheidung liegt immer bei der Leitung
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold">
                          4 offene Punkte
                        </span>
                      </div>

                      <div className="space-y-3">
                        <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold mt-0.5">
                              DRINGEND
                            </span>
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                Frühdienst heute (13.01.) unterbesetzt (3/4) nach Krankmeldung
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                Welle 1 läuft: Felix Lang (Eignungswert 94) und Hanna Vogel (88) angefragt.
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => setActiveNav('m6')}
                            className="shrink-0 px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                          >
                            Ersatz steuern
                          </button>
                        </div>

                        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="px-2 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-bold mt-0.5">
                              PLANUNG
                            </span>
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                Dienstplan Februar 2027 im Entwurfsstatus (Qualität {plans[1]?.qualityScore}/100)
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                3 neue Wunschfrei-Einträge aus Schichtwerk Mobile eingegangen. Szenario-Optimierung bereit.
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => {
                              setActiveNav('m2');
                              setPlanMonth('2027-02');
                            }}
                            className="shrink-0 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                          >
                            Planen
                          </button>
                        </div>

                        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="px-2 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold mt-0.5">
                              PRÄVENTION
                            </span>
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                {permissions.canViewIndividualFrs
                                  ? 'Erhöhter Fatigue-Indikator (FRS 67) bei Jonas Schmitt'
                                  : '1 Belastungshinweis in Station 4B (FRS > 60)'}
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                4 Nachtdienste in Folge + 1 Rückwärtswechsel. Erholungsblock empfohlen (kein Auto-Ausschluss).
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => setActiveNav('m4')}
                            className="shrink-0 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                          >
                            Ansehen
                          </button>
                        </div>

                        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold mt-0.5">
                              ANTRÄGE
                            </span>
                            <div>
                              <div className="text-sm font-bold text-slate-900">
                                {openVacationsCount} offene Urlaubsanträge & 1 geprüfter Diensttausch
                              </div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                Zeitraum 16.–19.02.2027 zeigt Überschneidung (Anna Becker & Felix Lang).
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => setActiveNav('m7')}
                            className="shrink-0 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                          >
                            Entscheiden
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 14-DAY BESETZUNGSPROGNOSE CHART */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">14-Tage-Besetzungsprognose (Soll vs. Geplant)</h2>
                      <p className="text-xs text-slate-500">
                        Station 4B Kardiologie · 13.01. bis 26.01.2027 · Tages-Soll: 9 Dienste (4 F / 3 S / 2 N)
                      </p>
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-[#0D9488]" /> Geplant (Soll erreicht)
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-xs bg-amber-500" /> Unterbesetzung (&lt; 9)
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-0.5 bg-slate-400 border-t border-dashed border-slate-600" /> Soll-Linie (9)
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end h-44 pt-6 border-b border-slate-200 pb-2">
                    {forecast14Days.map((d) => {
                      const pct = Math.min(100, Math.round((d.planned / 10) * 100));
                      const under = d.planned < d.target;
                      return (
                        <div key={d.date} className="flex flex-col items-center h-full justify-end group">
                          <span
                            className={`text-[11px] font-bold mb-1 ${
                              under ? 'text-amber-600' : 'text-slate-700'
                            }`}
                          >
                            {d.planned}/{d.target}
                          </span>
                          <div className="w-full max-w-[34px] bg-slate-100 rounded-t-md h-28 flex items-end overflow-hidden relative">
                            <div
                              style={{ height: `${pct}%` }}
                              className={`w-full rounded-t-md transition-all ${
                                under ? 'bg-amber-500' : 'bg-[#0D9488]'
                              }`}
                            />
                          </div>
                          <span className="text-[11px] text-slate-500 mt-1.5 font-medium">{d.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* M1 – MITARBEITENDE & VERTRÄGE                                  */}
            {/* ============================================================== */}
            {activeNav === 'm1' && (
              <div className="space-y-5">
                <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        M1 · Mitarbeitende & Verträge ({employees.length} Teammitglieder)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Station 4B Kardiologie · Vertragsumfang, Qualifikationen & nicht-medizinische Einsatzrestriktionen
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {permissions.canEditContracts ? (
                        <button
                          onClick={() => setShowNewEmpModal(true)}
                          className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                        >
                          <Plus className="w-4 h-4" />
                          Mitarbeitende anlegen
                        </button>
                      ) : (
                        <span className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-xs flex items-center gap-1.5 border border-slate-200">
                          <Lock className="w-3.5 h-3.5" />
                          Vertragsbearbeitung nur Personalabteilung / Admin (M1-R06)
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Search & Filter */}
                  <div className="flex flex-wrap items-center gap-3 mb-4">
                    <div className="relative flex-1 min-w-[220px]">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={empSearch}
                        onChange={(e) => setEmpSearch(e.target.value)}
                        placeholder="Nach Name, Personalnummer oder Rolle suchen..."
                        className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-teal-600"
                      />
                    </div>
                    <select
                      value={empFilterQual}
                      onChange={(e) => setEmpFilterQual(e.target.value)}
                      className="text-xs border border-slate-300 rounded-lg px-3 py-2 bg-white text-slate-700"
                    >
                      <option value="all">Alle Qualifikationen</option>
                      <option value="Praxisanleitung">Praxisanleitung</option>
                      <option value="expiring">Qualifikation läuft bald ab (&lt;60 Tage)</option>
                      <option value="restrictions">Mit Einsatzrestriktion</option>
                    </select>
                  </div>

                  {/* Team Roster Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 bg-slate-50/70">
                          <th className="py-2.5 px-3 font-semibold">Pers.-Nr. / Name</th>
                          <th className="py-2.5 px-3 font-semibold">Funktion</th>
                          <th className="py-2.5 px-3 font-semibold">VK / Vertrag</th>
                          <th className="py-2.5 px-3 font-semibold">Jan. Soll / Ist</th>
                          <th className="py-2.5 px-3 font-semibold">Qualifikationen</th>
                          <th className="py-2.5 px-3 font-semibold">Restriktionen (M1-R03)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">Profil</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {employees
                          .filter((e) => {
                            const matchText =
                              e.name.toLowerCase().includes(empSearch.toLowerCase()) ||
                              e.persNr.toLowerCase().includes(empSearch.toLowerCase()) ||
                              e.role.toLowerCase().includes(empSearch.toLowerCase());
                            if (!matchText) return false;
                            if (empFilterQual === 'Praxisanleitung') {
                              return e.qualifications.some((q) => q.name.includes('Praxisanleitung'));
                            }
                            if (empFilterQual === 'expiring') {
                              return e.qualifications.some((q) => q.status === 'expiring');
                            }
                            if (empFilterQual === 'restrictions') {
                              return e.restrictions.length > 0;
                            }
                            return true;
                          })
                          .map((emp) => {
                            const hasExpiring = emp.qualifications.some((q) => q.status === 'expiring');
                            return (
                              <tr
                                key={emp.id}
                                onClick={() => setSelectedEmpId(emp.id)}
                                className="hover:bg-slate-50 cursor-pointer"
                              >
                                <td className="py-3 px-3">
                                  <div className="font-bold text-slate-900">{emp.name}</div>
                                  <div className="text-[11px] text-slate-400">{emp.persNr}</div>
                                </td>
                                <td className="py-3 px-3 text-slate-700">{emp.role}</td>
                                <td className="py-3 px-3 font-semibold text-slate-900">
                                  {Math.round(emp.fte * 100)}% ({(emp.weeklyHoursBase * emp.fte).toFixed(1)}h/Wo)
                                </td>
                                <td className="py-3 px-3">
                                  <span>
                                    {emp.sollHoursJan}h / <strong>{emp.istHoursJan}h</strong>
                                  </span>
                                  <span
                                    className={`ml-1.5 text-[11px] font-semibold ${
                                      emp.saldoHours >= 0 ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    ({emp.saldoHours >= 0 ? `+${emp.saldoHours}` : emp.saldoHours}h)
                                  </span>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex flex-wrap gap-1">
                                    {emp.qualifications.map((q) => (
                                      <span
                                        key={q.name}
                                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                          q.status === 'expiring'
                                            ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                            : 'bg-slate-100 text-slate-700'
                                        }`}
                                      >
                                        {q.name}
                                        {q.status === 'expiring' && ' (läuft ab!)'}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  {emp.restrictions.length > 0 ? (
                                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px]">
                                      {emp.restrictions[0]}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Keine</span>
                                  )}
                                </td>
                                <td className="py-3 px-3 text-right">
                                  <button className="text-teal-700 font-semibold hover:underline">
                                    Details {hasExpiring && '⚠'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Employee Profile Drawer Modal */}
                {selectedEmp && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
                    <div className="bg-white w-full max-w-xl h-full overflow-y-auto p-6 shadow-2xl flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between pb-4 border-b border-slate-200">
                          <div>
                            <span className="text-xs font-semibold text-teal-700">{selectedEmp.persNr}</span>
                            <h3 className="text-xl font-bold text-slate-900">{selectedEmp.name}</h3>
                            <p className="text-xs text-slate-500">{selectedEmp.role}</p>
                          </div>
                          <button
                            onClick={() => setSelectedEmpId(null)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </div>

                        {/* Tabs */}
                        <div className="flex gap-2 border-b border-slate-200 mt-4 mb-5">
                          {[
                            { id: 'stammdaten', label: 'Stammdaten & Vertrag' },
                            { id: 'qualifikationen', label: 'Qualifikationen' },
                            { id: 'restriktionen', label: 'Verfügbarkeit' },
                            { id: 'verlauf', label: 'Verlauf' },
                          ].map((t) => (
                            <button
                              key={t.id}
                              onClick={() => setEmpDrawerTab(t.id as any)}
                              className={`pb-2.5 px-2 text-xs font-semibold border-b-2 transition-colors ${
                                empDrawerTab === t.id
                                  ? 'border-teal-600 text-teal-700'
                                  : 'border-transparent text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {t.label}
                            </button>
                          ))}
                        </div>

                        {empDrawerTab === 'stammdaten' && (
                          <div className="space-y-4 text-xs">
                            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-700">Vertragsumfang (VK-Anteil)</span>
                                <span className="font-bold text-slate-900">{Math.round(selectedEmp.fte * 100)}%</span>
                              </div>
                              {permissions.canEditContracts ? (
                                <div className="flex flex-wrap gap-2">
                                  {[1.0, 0.85, 0.75, 0.5].map((val) => (
                                    <button
                                      key={val}
                                      onClick={() => handleUpdateEmployeeFte(selectedEmp, val)}
                                      className={`px-3 py-1.5 rounded-lg font-semibold border ${
                                        selectedEmp.fte === val
                                          ? 'bg-[#0D9488] text-white border-teal-700'
                                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                      }`}
                                    >
                                      {Math.round(val * 100)}%
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-500">
                                  Hinweis (M1-R06): Vertragsänderung (z. B. 100% → 75% mit automatischer Konfliktprüfung)
                                  ist in der Rolle <strong>Personalabteilung</strong> freigeschaltet.
                                </p>
                              )}
                              <div className="pt-2 border-t border-slate-200 text-slate-600">
                                <div>
                                  <strong>Soll-Stunden-Formel:</strong>{' '}
                                  <code>Wochenarbeitszeit (38,5h) × Arbeitstage (5) / 5 × VK</code>
                                </div>
                                <div className="mt-1">
                                  Monats-Soll Jan. 2027: <strong>{selectedEmp.sollHoursJan} Std.</strong> · Geplant/Ist:{' '}
                                  <strong>{selectedEmp.istHoursJan} Std.</strong>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-3 gap-3">
                              <div className="p-3 rounded-lg border border-slate-200">
                                <div className="text-slate-500">Urlaubsanspruch</div>
                                <div className="text-lg font-bold text-slate-900">{selectedEmp.vacationTotal} Tage</div>
                              </div>
                              <div className="p-3 rounded-lg border border-slate-200">
                                <div className="text-slate-500">Genommen / Geplant</div>
                                <div className="text-lg font-bold text-teal-700">
                                  {selectedEmp.vacationUsed + selectedEmp.vacationPlanned} Tage
                                </div>
                              </div>
                              <div className="p-3 rounded-lg border border-slate-200">
                                <div className="text-slate-500">Resturlaub</div>
                                <div className="text-lg font-bold text-slate-900">
                                  {selectedEmp.vacationTotal -
                                    selectedEmp.vacationUsed -
                                    selectedEmp.vacationPlanned}{' '}
                                  Tage
                                </div>
                              </div>
                            </div>
                          </div>
                        )}

                        {empDrawerTab === 'qualifikationen' && (
                          <div className="space-y-3 text-xs">
                            {selectedEmp.qualifications.map((q) => (
                              <div
                                key={q.name}
                                className={`p-3.5 rounded-xl border flex items-center justify-between ${
                                  q.status === 'expiring'
                                    ? 'bg-amber-50 border-amber-300'
                                    : 'bg-white border-slate-200'
                                }`}
                              >
                                <div>
                                  <div className="font-bold text-slate-900">{q.name}</div>
                                  <div className="text-slate-500">Gültig bis: {q.validUntil}</div>
                                </div>
                                <span
                                  className={`px-2.5 py-1 rounded-full font-semibold ${
                                    q.status === 'expiring'
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {q.status === 'expiring' ? 'Läuft in < 60 Tagen ab' : 'Gültig'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {empDrawerTab === 'restriktionen' && (
                          <div className="space-y-3 text-xs">
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-slate-600">
                              <strong>Datenschutz-Vorgabe (M1-R03):</strong> Es werden ausschließlich organisatorische
                              Einsatzrestriktionen gespeichert – keinerlei medizinische Diagnosen oder Freitext-Gründe.
                            </div>
                            {selectedEmp.restrictions.length === 0 ? (
                              <p className="text-slate-500 py-4">Keine aktiven Einsatzrestriktionen hinterlegt.</p>
                            ) : (
                              selectedEmp.restrictions.map((r) => (
                                <div
                                  key={r}
                                  className="p-3 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-950 font-medium"
                                >
                                  {r}
                                </div>
                              ))
                            )}
                          </div>
                        )}

                        {empDrawerTab === 'verlauf' && (
                          <div className="space-y-2 text-xs">
                            <div className="p-3 rounded-lg border border-slate-200">
                              <div className="font-semibold text-slate-800">02.01.2027 · Vertragsdaten geprüft</div>
                              <div className="text-slate-500">Abgleich mit SAP HR Schnittstelle erfolgreich.</div>
                            </div>
                            <div className="p-3 rounded-lg border border-slate-200">
                              <div className="font-semibold text-slate-800">18.12.2026 · Dienstplan Jan. 2027 zugewiesen</div>
                              <div className="text-slate-500">Soll-Stunden-Abweichung innerhalb Toleranz (±5h).</div>
                            </div>
                          </div>
                        )}
                      </div>

                      <button
                        onClick={() => setSelectedEmpId(null)}
                        className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold mt-6"
                      >
                        Schließen
                      </button>
                    </div>
                  </div>
                )}

                {/* New Employee Modal */}
                {showNewEmpModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
                      <h3 className="text-lg font-bold text-slate-900">Neue Pflegeperson anlegen (Station 4B)</h3>
                      <div className="space-y-3 text-xs">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Vollständiger Name</label>
                          <input
                            type="text"
                            value={newEmpForm.name}
                            onChange={(e) => setNewEmpForm({ ...newEmpForm, name: e.target.value })}
                            placeholder="z. B. Leonie Hartmann"
                            className="w-full border border-slate-300 rounded-lg px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Funktion / Qualifikation</label>
                          <select
                            value={newEmpForm.role}
                            onChange={(e) => setNewEmpForm({ ...newEmpForm, role: e.target.value })}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value="Pflegefachperson">Pflegefachperson</option>
                            <option value="Pflegefachperson · Praxisanleitung">Pflegefachperson · Praxisanleitung</option>
                            <option value="Pflegefachhelfer (KPH)">Pflegefachhelfer (KPH)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Vertragsumfang (VK)</label>
                          <select
                            value={newEmpForm.fte}
                            onChange={(e) => setNewEmpForm({ ...newEmpForm, fte: parseFloat(e.target.value) })}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value={1.0}>100% (38,5 Std./Woche)</option>
                            <option value={0.8}>80% (30,8 Std./Woche)</option>
                            <option value={0.75}>75% (28,9 Std./Woche)</option>
                            <option value={0.5}>50% (19,25 Std./Woche)</option>
                          </select>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          onClick={() => setShowNewEmpModal(false)}
                          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={handleCreateEmployee}
                          className="px-4 py-2 rounded-lg bg-[#0D9488] text-white text-xs font-semibold"
                        >
                          Speichern
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M2 – KI-DIENSTPLANUNG                                          */}
            {/* ============================================================== */}
            {activeNav === 'm2' && (
              <div className="space-y-4">
                {/* Top Control Toolbar */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Month Selector */}
                    <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                      <button
                        onClick={() => setPlanMonth('2027-01')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          planMonth === '2027-01' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Januar 2027 (Veröffentlicht)
                      </button>
                      <button
                        onClick={() => setPlanMonth('2027-02')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                          planMonth === '2027-02' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Februar 2027 ({plans.find((p) => p.month === '2027-02')?.status})
                      </button>
                    </div>

                    {/* View Switcher */}
                    <div className="inline-flex flex-wrap rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                      {[
                        { id: 'monat', label: 'Monat' },
                        { id: 'woche', label: 'Woche' },
                        { id: 'tag', label: 'Tag' },
                        { id: 'bedarf', label: 'Bedarf & Abdeckung' },
                        { id: 'konflikte', label: 'Konflikte' },
                        { id: 'versionen', label: 'Versionen' },
                      ].map((v) => (
                        <button
                          key={v.id}
                          onClick={() => setPlanView(v.id as any)}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                            planView === v.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Primary AI & Publish Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    {permissions.canEditRoster && (
                      <button
                        onClick={() => setShowAiGeneratorModal(true)}
                        className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Sparkles className="w-4 h-4" />
                        Plan generieren (3 Szenarien)
                      </button>
                    )}
                    {permissions.canPublishRoster && (
                      <button
                        onClick={handlePublishPlan}
                        className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Freigeben & veröffentlichen
                      </button>
                    )}
                  </div>
                </div>

                {/* Plan Metrics Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Planqualität</div>
                    <div className="text-lg font-bold text-slate-900">{activePlanObj.qualityScore}/100</div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Schichtabdeckung</div>
                    <div className="text-lg font-bold text-teal-700">{activePlanObj.coveragePct}%</div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Harte Verstöße</div>
                    <div className="text-lg font-bold text-emerald-700">{activePlanObj.hardViolations}</div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Wunscherfüllung</div>
                    <div className="text-lg font-bold text-slate-900">{activePlanObj.wishFulfillmentPct}%</div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Fairness-Index</div>
                    <div className="text-lg font-bold text-slate-900">{activePlanObj.fairnessScore}/100</div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-slate-200 text-xs">
                    <div className="text-slate-500">Ø / Max FRS</div>
                    <div className="text-lg font-bold text-slate-900">
                      {activePlanObj.avgFrs} / {activePlanObj.maxFrs}
                    </div>
                  </div>
                </div>

                {/* Legend & Drag-and-Drop Hint */}
                <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-600">Legende:</span>
                    {(['F', 'S', 'N', 'U', 'FB', 'K'] as ShiftCode[]).map((c) => (
                      <span
                        key={c}
                        className={`px-2 py-0.5 rounded border font-semibold ${SHIFT_META[c].bg} ${SHIFT_META[c].text} ${SHIFT_META[c].border}`}
                      >
                        {c} = {SHIFT_META[c].label}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Lock className="w-3 h-3 text-slate-600" /> Fixiert (M2-R03)
                    </span>
                    <span className="px-1.5 py-0.5 rounded border-2 border-amber-400 bg-amber-50 text-amber-900 font-medium">
                      Gelber Rahmen = &lt;72h Änderung (M2-R08)
                    </span>
                    <span className="text-teal-700 font-semibold">
                      Tipp: Zelle anklicken oder per Drag & Drop verschieben!
                    </span>
                  </div>
                </div>

                {/* VIEW 1 & 2: MONAT / WOCHE INTERACTIVE ROSTER MATRIX */}
                {(planView === 'monat' || planView === 'woche') && (
                  <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                    {planView === 'woche' && (
                      <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                        <button
                          onClick={() => setWeekStartDay(Math.max(1, weekStartDay - 7))}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white flex items-center gap-1"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" /> Vorherige Woche
                        </button>
                        <span className="font-bold text-slate-800">
                          Wochenansicht: {weekStartDay}. – {Math.min(planMonth === '2027-01' ? 31 : 28, weekStartDay + 6)}.
                          {planMonth === '2027-01' ? '01.2027' : '02.2027'}
                        </span>
                        <button
                          onClick={() => setWeekStartDay(Math.min(22, weekStartDay + 7))}
                          className="px-2.5 py-1 rounded border border-slate-300 bg-white flex items-center gap-1"
                        >
                          Nächste Woche <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[11px]">
                        <thead>
                          <tr className="bg-slate-100 border-b border-slate-200 text-slate-600">
                            <th className="sticky left-0 z-10 bg-slate-100 py-2.5 px-3 text-left font-bold min-w-[175px] border-r border-slate-200">
                              Mitarbeitende (4B)
                            </th>
                            {Array.from({ length: planMonth === '2027-01' ? 31 : 28 }, (_, i) => i + 1)
                              .filter((d) =>
                                planView === 'woche' ? d >= weekStartDay && d <= weekStartDay + 6 : true
                              )
                              .map((day) => {
                                const iso = `${planMonth}-${String(day).padStart(2, '0')}`;
                                const isToday = iso === TODAY_ISO;
                                return (
                                  <th
                                    key={day}
                                    className={`py-2 px-1 text-center font-semibold min-w-[34px] border-r border-slate-200 ${
                                      isToday ? 'bg-teal-600 text-white' : ''
                                    }`}
                                  >
                                    <div>{day}</div>
                                    <div className="text-[9px] opacity-75">
                                      {['Fr', 'Sa', 'So', 'Mo', 'Di', 'Mi', 'Do'][(day - 1) % 7]}
                                    </div>
                                  </th>
                                );
                              })}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {employees.map((emp) => (
                            <tr key={emp.id} className="hover:bg-slate-50/70">
                              <td className="sticky left-0 z-10 bg-white py-2 px-3 border-r border-slate-200">
                                <div className="font-bold text-slate-900 truncate">{emp.name}</div>
                                <div className="text-[10px] text-slate-500">
                                  {Math.round(emp.fte * 100)}% · Präf: {emp.shiftPreference}
                                </div>
                              </td>
                              {Array.from({ length: planMonth === '2027-01' ? 31 : 28 }, (_, i) => i + 1)
                                .filter((d) =>
                                  planView === 'woche' ? d >= weekStartDay && d <= weekStartDay + 6 : true
                                )
                                .map((day) => {
                                  const iso = `${planMonth}-${String(day).padStart(2, '0')}`;
                                  const cell = shifts.find((s) => s.employeeId === emp.id && s.date === iso);
                                  const code: ShiftCode = cell?.code || 'Frei';
                                  const meta = SHIFT_META[code];
                                  return (
                                    <td
                                      key={day}
                                      onDragOver={(e) => e.preventDefault()}
                                      onDrop={() => {
                                        if (draggedShift) {
                                          handleAssignShift(emp.id, iso, draggedShift.code);
                                          setDraggedShift(null);
                                        }
                                      }}
                                      className={`p-0.5 text-center border-r border-slate-100 ${
                                        iso === TODAY_ISO ? 'bg-teal-50/50' : ''
                                      }`}
                                    >
                                      <button
                                        draggable={permissions.canEditRoster && code !== 'Frei'}
                                        onDragStart={() =>
                                          setDraggedShift({ employeeId: emp.id, date: iso, code })
                                        }
                                        onClick={() => setEditingCell({ employeeId: emp.id, date: iso })}
                                        title={`${emp.name} · ${iso}: ${meta.label} (${cell?.reason || ''})`}
                                        className={`w-full h-7 rounded font-bold text-[11px] flex items-center justify-center relative transition-transform hover:scale-105 ${
                                          meta.bg
                                        } ${meta.text} border ${
                                          cell?.shortNotice ? 'border-2 border-amber-400' : meta.border
                                        }`}
                                      >
                                        {meta.short}
                                        {cell?.fixed && (
                                          <Lock className="w-2.5 h-2.5 absolute top-0.5 right-0.5 opacity-75" />
                                        )}
                                      </button>
                                    </td>
                                  );
                                })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* VIEW 3: TAG (DAY DETAIL VIEW) */}
                {planView === 'tag' && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold text-slate-900">Tagesansicht: {selectedDayDetail}</h3>
                      <input
                        type="date"
                        value={selectedDayDetail}
                        onChange={(e) => setSelectedDayDetail(e.target.value)}
                        className="text-xs border border-slate-300 rounded-lg px-3 py-1.5"
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {(['F', 'S', 'N'] as ('F' | 'S' | 'N')[]).map((sc) => {
                        const list = shifts.filter((s) => s.date === selectedDayDetail && s.code === sc);
                        const target = sc === 'F' ? 4 : sc === 'S' ? 3 : 2;
                        return (
                          <div key={sc} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50">
                            <div className="flex items-center justify-between mb-3">
                              <span className="font-bold text-sm text-slate-900">
                                {SHIFT_META[sc].label} ({SHIFT_META[sc].time})
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                                  list.length < target
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {list.length}/{target}
                              </span>
                            </div>
                            <div className="space-y-2">
                              {list.map((item) => {
                                const emp = employees.find((e) => e.id === item.employeeId);
                                return (
                                  <div
                                    key={item.id}
                                    className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs flex items-center justify-between"
                                  >
                                    <div>
                                      <div className="font-bold text-slate-900">{emp?.name}</div>
                                      <div className="text-[11px] text-slate-500">{emp?.role}</div>
                                    </div>
                                    <button
                                      onClick={() => setEditingCell({ employeeId: item.employeeId, date: item.date })}
                                      className="text-teal-700 font-semibold hover:underline"
                                    >
                                      Bearbeiten
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* VIEW 4: BEDARF & ABDECKUNG */}
                {planView === 'bedarf' && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                    <h3 className="text-base font-bold text-slate-900 mb-3">
                      Bedarf & Schichtabdeckung ({planMonth})
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2 px-3">Datum</th>
                            <th className="py-2 px-3">Früh (Soll 4)</th>
                            <th className="py-2 px-3">Spät (Soll 3)</th>
                            <th className="py-2 px-3">Nacht (Soll 2)</th>
                            <th className="py-2 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Array.from({ length: 14 }, (_, i) => i + 12).map((d) => {
                            const iso = `${planMonth}-${String(d).padStart(2, '0')}`;
                            const f = shifts.filter((s) => s.date === iso && s.code === 'F').length;
                            const s = shifts.filter((s) => s.date === iso && s.code === 'S').length;
                            const n = shifts.filter((s) => s.date === iso && s.code === 'N').length;
                            const ok = f >= 4 && s >= 3 && n >= 2;
                            return (
                              <tr key={iso}>
                                <td className="py-2.5 px-3 font-semibold">{iso}</td>
                                <td className={`py-2.5 px-3 font-bold ${f < 4 ? 'text-rose-600' : 'text-slate-800'}`}>
                                  {f} / 4
                                </td>
                                <td className={`py-2.5 px-3 font-bold ${s < 3 ? 'text-rose-600' : 'text-slate-800'}`}>
                                  {s} / 3
                                </td>
                                <td className={`py-2.5 px-3 font-bold ${n < 2 ? 'text-rose-600' : 'text-slate-800'}`}>
                                  {n} / 2
                                </td>
                                <td className="py-2.5 px-3">
                                  {ok ? (
                                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-semibold">
                                      Vollständig besetzt
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold">
                                      Unterbesetzt
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* VIEW 5: KONFLIKTE */}
                {planView === 'konflikte' && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
                    <h3 className="text-base font-bold text-slate-900">Regel- & Konfliktprüfung ({planMonth})</h3>
                    <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                      <div>
                        <strong>0 harte Verstöße (ArbZG / TVöD / Qualifikation):</strong> Alle geplanten Dienste halten die
                        Mindestruhezeit von 11 Stunden ein. Testen Sie gerne eine Spät → Früh-Zuweisung im Plan, um die
                        Echtzeit-Blockade zu sehen!
                      </div>
                    </div>
                  </div>
                )}

                {/* VIEW 6: VERSIONEN */}
                {planView === 'versionen' && (
                  <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
                    <h3 className="text-base font-bold text-slate-900">Unveränderliche Planversionen (M2-R06)</h3>
                    {plans.map((p) => (
                      <div
                        key={p.id}
                        className="p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="font-bold text-sm text-slate-900">
                            {p.month} · {p.version}
                          </div>
                          <div className="text-slate-500">
                            Szenario: {p.scenarioName} · Qualität: {p.qualityScore}/100 · Fairness: {p.fairnessScore}/100
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full font-semibold ${
                            p.status === 'Veröffentlicht'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* CELL EDIT MODAL WITH "WARUM DIESE ZUWEISUNG?" EXPLANATION */}
                {editingCell && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    {(() => {
                      const emp = employees.find((e) => e.id === editingCell.employeeId);
                      const cell = shifts.find(
                        (s) => s.employeeId === editingCell.employeeId && s.date === editingCell.date
                      );
                      return (
                        <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl">
                          <div className="flex items-start justify-between">
                            <div>
                              <span className="text-xs font-semibold text-teal-700">{editingCell.date}</span>
                              <h3 className="text-lg font-bold text-slate-900">{emp?.name}</h3>
                              <p className="text-xs text-slate-500">{emp?.role}</p>
                            </div>
                            <button onClick={() => setEditingCell(null)} className="text-slate-400 hover:text-slate-600">
                              <X className="w-5 h-5" />
                            </button>
                          </div>

                          {/* Explainability Box */}
                          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                            <div className="font-bold text-slate-800 flex items-center gap-1.5">
                              <HelpCircle className="w-4 h-4 text-teal-600" />
                              Warum diese Zuweisung?
                            </div>
                            <p className="text-slate-600">{cell?.reason || 'Reguläre Planzuweisung'}</p>
                            <p className="text-[11px] text-slate-400">Zuletzt bearbeitet: {cell?.updatedBy}</p>
                          </div>

                          {permissions.canEditRoster ? (
                            <>
                              <div>
                                <div className="text-xs font-semibold text-slate-700 mb-2">
                                  Dienst zuweisen (Echtzeit-Regelprüfung aktiv):
                                </div>
                                <div className="grid grid-cols-3 gap-2">
                                  {(['F', 'S', 'N', 'Frei', 'U', 'FB'] as ShiftCode[]).map((c) => (
                                    <button
                                      key={c}
                                      onClick={() => handleAssignShift(editingCell.employeeId, editingCell.date, c)}
                                      className={`py-2 px-3 rounded-lg border text-xs font-bold ${SHIFT_META[c].bg} ${SHIFT_META[c].text} ${SHIFT_META[c].border} hover:opacity-90`}
                                    >
                                      {c} · {SHIFT_META[c].label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="pt-2 border-t border-slate-200 flex items-center justify-between">
                                <button
                                  onClick={() => handleToggleFixShift(editingCell.employeeId, editingCell.date)}
                                  className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 hover:text-teal-700"
                                >
                                  {cell?.fixed ? (
                                    <>
                                      <Unlock className="w-4 h-4 text-amber-600" /> Fixierung aufheben
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-4 h-4 text-teal-600" /> Schicht fixieren (M2-R03)
                                    </>
                                  )}
                                </button>
                                <button
                                  onClick={() => setEditingCell(null)}
                                  className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                                >
                                  Schließen
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="text-xs text-slate-500">
                              Schreibschutz aktiv für Rolle <strong>{currentUser.roleLabel}</strong>.
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                {/* HARD RULE VIOLATION BLOCKING MODAL (e.g., Spät -> Früh < 11h) */}
                {ruleViolationModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border-2 border-rose-500 max-w-lg w-full p-6 space-y-4 shadow-2xl">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-6 h-6" />
                        </div>
                        <div>
                          <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                            REGELVERSTOSS BLOCKIERT · {ruleViolationModal.ruleCode}
                          </span>
                          <h3 className="text-lg font-bold text-slate-900 mt-1">
                            Zuweisung nicht zulässig (Mindestruhezeit unterschritten)
                          </h3>
                          <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                            {ruleViolationModal.explanation}
                          </p>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-2">
                        <div className="text-xs font-bold text-teal-900">
                          3 regelkonforme KI-Alternativen für {ruleViolationModal.date}:
                        </div>
                        {ruleViolationModal.alternatives.map((alt) => (
                          <button
                            key={alt.shift}
                            onClick={() =>
                              handleAssignShift(ruleViolationModal.employeeId, ruleViolationModal.date, alt.shift)
                            }
                            className="w-full text-left p-2.5 rounded-lg bg-white border border-teal-200 hover:border-teal-500 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-bold text-slate-900">{alt.label}</div>
                              <div className="text-[11px] text-slate-500">{alt.reason}</div>
                            </div>
                            <span className="text-teal-700 font-semibold">Übernehmen →</span>
                          </button>
                        ))}
                      </div>

                      <div className="flex justify-end">
                        <button
                          onClick={() => setRuleViolationModal(null)}
                          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                        >
                          Abbrechen
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* AI PLAN GENERATOR MODAL (3 SCENARIOS) */}
                {showAiGeneratorModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full p-6 space-y-5 shadow-2xl">
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="text-lg font-bold text-slate-900">
                            KI-Dienstplan-Optimierung · Februar 2027
                          </h3>
                          <p className="text-xs text-slate-500">
                            Wählen Sie eines von 3 berechneten Szenarien. Fixierte Schichten (M2-R03) bleiben unberührt.
                          </p>
                        </div>
                        <button
                          onClick={() => setShowAiGeneratorModal(false)}
                          className="text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        {[
                          {
                            id: 'ausgewogen',
                            title: '1. Ausgewogen (empfohlen)',
                            badge: 'EMPFOHLEN',
                            metrics: [
                              'Abdeckung: 100%',
                              'Harte Verstöße: 0',
                              'Wunscherfüllung: 86%',
                              'Fairness: 83/100',
                              'Ø / max Belastung: 33 / 48',
                            ],
                          },
                          {
                            id: 'praeferenz',
                            title: '2. Präferenzorientiert',
                            badge: 'MAX. WÜNSCHE',
                            metrics: [
                              'Abdeckung: 99%',
                              'Harte Verstöße: 0',
                              'Wunscherfüllung: 92%',
                              'Fairness: 68/100',
                              'Ø / max Belastung: 32 / 53',
                            ],
                          },
                          {
                            id: 'erholung',
                            title: '3. Erholungsorientiert',
                            badge: 'MIN. BELASTUNG',
                            metrics: [
                              'Abdeckung: 100%',
                              'Harte Verstöße: 0',
                              'Wunscherfüllung: 84%',
                              'Fairness: 81/100',
                              'Ø / max Belastung: 32 / 45',
                              'Rückwärtswechsel: 0',
                            ],
                          },
                        ].map((sc) => (
                          <button
                            key={sc.id}
                            onClick={() => setSelectedScenario(sc.id as any)}
                            className={`text-left p-4 rounded-xl border-2 transition-all flex flex-col justify-between ${
                              selectedScenario === sc.id
                                ? 'border-[#0D9488] bg-teal-50/40'
                                : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div>
                              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                                {sc.badge}
                              </span>
                              <div className="font-bold text-sm text-slate-900 mt-2 mb-2">{sc.title}</div>
                              <ul className="space-y-1 text-slate-600">
                                {sc.metrics.map((m) => (
                                  <li key={m}>• {m}</li>
                                ))}
                              </ul>
                            </div>
                            <div className="mt-3 pt-2 border-t border-slate-200 font-semibold text-teal-700">
                              {selectedScenario === sc.id ? '✓ Ausgewählt' : 'Auswählen'}
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setShowAiGeneratorModal(false)}
                          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={handleApplyAiScenario}
                          className="px-4 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                        >
                          Szenario auf Februar 2027 übernehmen
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M3 – PRÄFERENZEN & WUNSCHFREI                                  */}
            {/* ============================================================== */}
            {activeNav === 'm3' && (
              <div className="space-y-5">
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">M3 · Präferenzen & Wunschfrei</h2>
                      <p className="text-xs text-slate-500">
                        Live-Synchronisation mit Schichtwerk Mobile · Fairness-Gewichtung (M3-R03) bei geringerer
                        Vorerfüllung
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                      {[
                        { id: 'wuensche', label: `Alle Wünsche (${wishes.length})` },
                        { id: 'uebersicht', label: 'Team-Übersicht & Gewicht' },
                        { id: 'einstellungen', label: 'Stationseinstellungen' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          onClick={() => setM3Tab(t.id as any)}
                          className={`px-3 py-1.5 rounded-md font-semibold ${
                            m3Tab === t.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Confidential Collaboration Preference Notice for Admin / PDL / HR / DSB */}
                  {!permissions.canViewConfidentialWishes && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 mb-4 flex items-center gap-2">
                      <EyeOff className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>
                        <strong>Zugriffsschutz (M3-R07):</strong> Vertrauliche Zusammenarbeits-Präferenzen sind für die
                        Rolle <strong>{currentUser.roleLabel}</strong> vollständig ausgeblendet.
                      </span>
                    </div>
                  )}

                  {m3Tab === 'wuensche' && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                            <th className="py-2.5 px-3">Mitarbeitende</th>
                            <th className="py-2.5 px-3">Datum</th>
                            <th className="py-2.5 px-3">Wunschart</th>
                            <th className="py-2.5 px-3">Priorität</th>
                            <th className="py-2.5 px-3">Quelle</th>
                            <th className="py-2.5 px-3">Status / Begründung</th>
                            <th className="py-2.5 px-3 text-right">Entscheidung</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {wishes.map((w) => (
                            <tr key={w.id}>
                              <td className="py-3 px-3 font-bold text-slate-900">{w.employeeName}</td>
                              <td className="py-3 px-3 font-medium">{w.date}</td>
                              <td className="py-3 px-3">{w.type}</td>
                              <td className="py-3 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                    w.priority === 'Stark'
                                      ? 'bg-indigo-100 text-indigo-900'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {w.priority}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-slate-500">{w.source}</td>
                              <td className="py-3 px-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                    w.status === 'Erfüllt'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : w.status === 'Abgelehnt'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {w.status}
                                </span>
                                {w.rejectionReason && (
                                  <span className="ml-2 text-slate-500">({w.rejectionReason})</span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right">
                                {w.status === 'Offen' && permissions.canEditRoster ? (
                                  <div className="inline-flex gap-1.5">
                                    <button
                                      onClick={() => handleWishDecision(w, 'Erfüllt')}
                                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                                    >
                                      Erfüllen
                                    </button>
                                    <button
                                      onClick={() => setRejectWishModal(w)}
                                      className="px-2.5 py-1 rounded bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50"
                                    >
                                      Ablehnen
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">–</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {m3Tab === 'uebersicht' && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500">
                            <th className="py-2.5 px-3">Mitarbeitende</th>
                            <th className="py-2.5 px-3">Wünsche (Quartal)</th>
                            <th className="py-2.5 px-3">Erfüllt</th>
                            <th className="py-2.5 px-3">Quote</th>
                            <th className="py-2.5 px-3">Fairness-Gewicht (M3-R03)</th>
                            <th className="py-2.5 px-3">Stamm-Präferenz</th>
                            {permissions.canViewConfidentialWishes && (
                              <th className="py-2.5 px-3">Vertrauliche Team-Präferenz (M3-R07)</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {employees.slice(0, 12).map((e) => {
                            const pct =
                              e.wishStats.submitted > 0
                                ? Math.round((e.wishStats.fulfilled / e.wishStats.submitted) * 100)
                                : 100;
                            return (
                              <tr key={e.id}>
                                <td className="py-2.5 px-3 font-bold text-slate-900">{e.name}</td>
                                <td className="py-2.5 px-3">{e.wishStats.submitted}</td>
                                <td className="py-2.5 px-3">{e.wishStats.fulfilled}</td>
                                <td className="py-2.5 px-3 font-semibold">{pct}%</td>
                                <td className="py-2.5 px-3">
                                  <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 font-bold">
                                    × {e.wishStats.weight.toFixed(2)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3">{e.shiftPreference}</td>
                                {permissions.canViewConfidentialWishes && (
                                  <td className="py-2.5 px-3 text-slate-600 italic">
                                    {e.confidentialCollabPref || 'Keine Angabe'}
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {m3Tab === 'einstellungen' && (
                    <div className="max-w-lg space-y-4 text-xs">
                      <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900">Starke Wünsche („Wunschfrei Priorität“)</div>
                          <div className="text-slate-500">Kontingent pro Person und Monat: {settings.strongWishQuota}</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={settings.allowStrongWishes}
                          onChange={async (e) => {
                            const upd = { ...settings, allowStrongWishes: e.target.checked };
                            setSettings(upd);
                            try {
                              await setDoc(getSharedDoc('stationSettings', upd.id), upd);
                            } catch (err) {
                              console.warn(err);
                            }
                          }}
                          className="w-4 h-4 accent-teal-600"
                        />
                      </div>
                      <div className="p-4 rounded-xl border border-slate-200 flex items-center justify-between">
                        <div>
                          <div className="font-bold text-slate-900">Schichtzeit-Präferenzen (F / S / N)</div>
                          <div className="text-slate-500">Berücksichtigung bei KI-Generierung</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={settings.allowShiftTimeWishes}
                          onChange={async (e) => {
                            const upd = { ...settings, allowShiftTimeWishes: e.target.checked };
                            setSettings(upd);
                            try {
                              await setDoc(getSharedDoc('stationSettings', upd.id), upd);
                            } catch (err) {
                              console.warn(err);
                            }
                          }}
                          className="w-4 h-4 accent-teal-600"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Wish Rejection Modal */}
                {rejectWishModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
                      <h3 className="text-base font-bold text-slate-900">
                        Wunsch ablehnen ({rejectWishModal.employeeName} · {rejectWishModal.date})
                      </h3>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Transparente Begründung für Mitarbeitende:
                        </label>
                        <select
                          value={selectedWishRejectReason}
                          onChange={(e) => setSelectedWishRejectReason(e.target.value as any)}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                        >
                          <option value="Mindestbesetzung">Mindestbesetzung</option>
                          <option value="Ruhezeitregel">Ruhezeitregel</option>
                          <option value="Gleiche Wünsche">Gleiche Wünsche im Team</option>
                          <option value="Qualifikationsmix">Qualifikationsmix</option>
                          <option value="Fairnessausgleich">Fairnessausgleich</option>
                        </select>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setRejectWishModal(null)}
                          className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={() => handleWishDecision(rejectWishModal, 'Abgelehnt', selectedWishRejectReason)}
                          className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold"
                        >
                          Ablehnung speichern
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M4 – FATIGUE-MONITOR                                           */}
            {/* ============================================================== */}
            {activeNav === 'm4' && (
              <div className="space-y-5">
                {/* Mandatory Non-Medical Disclaimer Banner (M4-R03) */}
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs sm:text-sm text-amber-950">
                    <strong>Wichtiger Hinweis (M4-R03):</strong> Vorläufiges, nicht validiertes Modell.
                    Organisatorischer Präventionsindikator (0–100) –{' '}
                    <strong>keine medizinische Diagnose, kein Instrument zur Leistungsüberwachung.</strong> Nie
                    automatischer Ausschluss von Diensten oder Einspringanfragen.
                  </div>
                </div>

                {!permissions.canViewIndividualFrs ? (
                  /* Aggregated View for PDL / Direktion / Personalrat / DSB / Admin (n >= 5) */
                  <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-lg font-bold text-slate-900">
                          Aggregierte Belastungsübersicht (Gruppengröße n ≥ 5 · M4-R02)
                        </h2>
                        <p className="text-xs text-slate-500">
                          Einzelpersonen-Scores sind zum Schutz vor Leistungs- und Verhaltenskontrolle gesperrt.
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-semibold">
                        Datenschutzkonform (n = 20)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
                      {[
                        { st: 'Station 4B Kardiologie (n=20)', avg: 34, maxGroup: '1 Person > 60', trend: 'Stabil' },
                        { st: 'Station 3A Gastro (n=18)', avg: 31, maxGroup: '0 Personen > 60', trend: 'Sinkend' },
                        { st: 'Station 5C Chirurgie (n=22)', avg: 38, maxGroup: '2 Personen > 60', trend: 'Leicht steigend' },
                        { st: 'ITS Intensiv (n=28)', avg: 41, maxGroup: '2 Personen > 60', trend: 'Stabil' },
                      ].map((g) => (
                        <div key={g.st} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                          <div className="font-bold text-slate-900 mb-2">{g.st}</div>
                          <div className="text-2xl font-bold text-teal-700">Ø {g.avg} / 100</div>
                          <div className="text-slate-600 mt-1">{g.maxGroup}</div>
                          <div className="text-[11px] text-slate-400 mt-1">Trend: {g.trend}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Individual Heatmap & Factor Breakdown for Stationsleitung */
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                      <h2 className="text-base font-bold text-slate-900 mb-1">
                        Team-Belastungs-Heatmap (KW 50 – KW 03 · 0–100)
                      </h2>
                      <p className="text-xs text-slate-500 mb-4">
                        Klicken Sie auf eine Person, um die Faktorenzerlegung und Erholungsempfehlungen anzuzeigen.
                      </p>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500">
                              <th className="py-2 px-2">Mitarbeitende</th>
                              {['KW 50', 'KW 51', 'KW 52', 'KW 01', 'KW 02', 'Aktuell'].map((kw) => (
                                <th key={kw} className="py-2 px-2 text-center">
                                  {kw}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {employees.slice(0, 12).map((emp) => (
                              <tr
                                key={emp.id}
                                onClick={() => setSelectedFrsEmpId(emp.id)}
                                className={`cursor-pointer ${
                                  selectedFrsEmpId === emp.id ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                                }`}
                              >
                                <td className="py-2 px-2 font-bold text-slate-900">{emp.name}</td>
                                {emp.frsHistory.map((val, idx) => (
                                  <td key={idx} className="py-1.5 px-1.5 text-center">
                                    <span
                                      className={`inline-block w-10 py-1 rounded font-bold ${
                                        val > 60
                                          ? 'bg-rose-100 text-rose-900 border border-rose-300'
                                          : val >= 45
                                          ? 'bg-amber-100 text-amber-900'
                                          : 'bg-emerald-50 text-emerald-800'
                                      }`}
                                    >
                                      {val}
                                    </span>
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Selected Person FRS Factor Breakdown */}
                    {(() => {
                      const target = employees.find((e) => e.id === selectedFrsEmpId) || employees[3];
                      return (
                        <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                          <div>
                            <span className="text-xs font-semibold text-teal-700">Faktorenzerlegung</span>
                            <h3 className="text-lg font-bold text-slate-900">{target.name}</h3>
                            <div className="mt-2 flex items-center gap-3">
                              <span
                                className={`text-3xl font-bold ${
                                  target.frsScore > 60 ? 'text-rose-600' : 'text-slate-900'
                                }`}
                              >
                                {target.frsScore} / 100
                              </span>
                              {target.frsScore > 60 && (
                                <span className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-xs font-bold">
                                  Belastungshinweis (&gt;60)
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-2.5 text-xs">
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between">
                              <span>Rückwärtswechsel (Spät → Früh)</span>
                              <strong>{target.frsFactors.backwardsRotations}</strong>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between">
                              <span>Nachtdienste in Folge</span>
                              <strong>{target.frsFactors.consecutiveNights} Nächte</strong>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between">
                              <span>Kurze Erholung nach Nachtblock</span>
                              <strong>{target.frsFactors.shortRecoveryAfterNight}</strong>
                            </div>
                            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between">
                              <span>Kumulierte Arbeitslast (14 Tage)</span>
                              <strong>{target.frsFactors.cumulativeWorkload} Pkt.</strong>
                            </div>
                          </div>

                          <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-950 space-y-1">
                            <div className="font-bold">Organisatorische Empfehlung:</div>
                            <p>
                              {target.frsScore > 60
                                ? 'Mindestens 2 zusammenhängende freie Tage nach aktuellem Nachtblock einplanen und Vorwärtsrotation (F → S → N) bevorzugen.'
                                : 'Belastungsprofil im grünen Bereich. Aktueller Rhythmus beibehalten.'}
                            </p>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M5 – KRANKMELDUNGEN                                            */}
            {/* ============================================================== */}
            {activeNav === 'm5' && (
              <div className="space-y-5">
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">M5 · Krankmeldungen & Abwesenheiten</h2>
                      <p className="text-xs text-slate-500">
                        Strikte Datensparsamkeit (M5-R01): Es werden keinerlei Diagnosen, Symptome oder Attesttexte
                        gespeichert.
                      </p>
                    </div>
                    {permissions.canEditRoster && (
                      <button
                        onClick={() => setShowNewAbsenceModal(true)}
                        className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Plus className="w-4 h-4" />
                        Stellvertretend erfassen (Anruf)
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                          <th className="py-2.5 px-3">Mitarbeitende</th>
                          <th className="py-2.5 px-3">Kategorie (ohne Diagnose)</th>
                          <th className="py-2.5 px-3">Zeitraum</th>
                          <th className="py-2.5 px-3">Meldeweg</th>
                          <th className="py-2.5 px-3">Betroffene Dienste</th>
                          <th className="py-2.5 px-3">Status</th>
                          <th className="py-2.5 px-3 text-right">Aktionen</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {absences.map((a) => (
                          <tr key={a.id}>
                            <td className="py-3 px-3 font-bold text-slate-900">{a.employeeName}</td>
                            <td className="py-3 px-3">
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-semibold">
                                {a.category} (abwesend)
                              </span>
                            </td>
                            <td className="py-3 px-3 font-medium">
                              {a.startDate} bis {a.endDate}
                            </td>
                            <td className="py-3 px-3 text-slate-600">{a.reportedVia}</td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1">
                                {a.affectedShifts.map((sh) => (
                                  <span
                                    key={sh}
                                    className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900"
                                  >
                                    {sh}
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`px-2 py-0.5 rounded-full font-semibold ${
                                  a.status === 'Beendet'
                                    ? 'bg-slate-100 text-slate-600'
                                    : a.status === 'Bestätigt'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {a.status}
                              </span>
                            </td>
                            <td className="py-3 px-3 text-right">
                              {permissions.canEditRoster && a.status !== 'Beendet' && (
                                <div className="inline-flex gap-1.5">
                                  {a.status === 'Gemeldet' && (
                                    <button
                                      onClick={async () => {
                                        const upd = { ...a, status: 'Bestätigt' as const };
                                        setAbsences((prev) => prev.map((x) => (x.id === a.id ? upd : x)));
                                        try {
                                          await setDoc(getSharedDoc('absences', a.id), upd);
                                          await appendAudit('M5 Krankmeldungen', `Abwesenheit bestätigt: ${a.employeeName}`);
                                        } catch (e) {
                                          console.warn(e);
                                        }
                                      }}
                                      className="px-2.5 py-1 rounded bg-teal-600 text-white font-semibold"
                                    >
                                      Bestätigen
                                    </button>
                                  )}
                                  <button
                                    onClick={async () => {
                                      const upd = { ...a, status: 'Beendet' as const };
                                      setAbsences((prev) => prev.map((x) => (x.id === a.id ? upd : x)));
                                      try {
                                        await setDoc(getSharedDoc('absences', a.id), upd);
                                        await appendAudit('M5 Krankmeldungen', `Abwesenheit beendet: ${a.employeeName}`);
                                      } catch (e) {
                                        console.warn(e);
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 font-semibold"
                                  >
                                    Beenden
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* New Absence Modal (Stellvertretend erfassen M5-R05) */}
                {showNewAbsenceModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
                      <h3 className="text-base font-bold text-slate-900">
                        Stellvertretend Abwesenheit erfassen (M5-R05)
                      </h3>
                      <p className="text-slate-500">
                        Es wird bewusst kein Feld für Diagnosen oder Symptome bereitgestellt (M5-R01). Betroffene
                        Schichten werden automatisch als offene Ersatzfälle in M6 angelegt.
                      </p>
                      <div className="space-y-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Mitarbeitende</label>
                          <select
                            value={absenceForm.employeeId}
                            onChange={(e) => setAbsenceForm({ ...absenceForm, employeeId: e.target.value })}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                          >
                            {employees.map((e) => (
                              <option key={e.id} value={e.id}>
                                {e.name} ({e.persNr})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Kategorie</label>
                          <select
                            value={absenceForm.category}
                            onChange={(e) =>
                              setAbsenceForm({ ...absenceForm, category: e.target.value as any })
                            }
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                          >
                            <option value="Krankmeldung">Krankmeldung</option>
                            <option value="Kind krank">Kind krank</option>
                            <option value="Sonderabwesenheit">Sonderabwesenheit</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Von</label>
                            <input
                              type="date"
                              value={absenceForm.startDate}
                              onChange={(e) => setAbsenceForm({ ...absenceForm, startDate: e.target.value })}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">Bis (voraussichtlich)</label>
                            <input
                              type="date"
                              value={absenceForm.endDate}
                              onChange={(e) => setAbsenceForm({ ...absenceForm, endDate: e.target.value })}
                              className="w-full border border-slate-300 rounded-lg px-3 py-2"
                            />
                          </div>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          onClick={() => setShowNewAbsenceModal(false)}
                          className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={handleCreateAbsence}
                          className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-semibold"
                        >
                          Erfassen & Ersatzfall öffnen
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M6 – ERSATZMANAGEMENT                                          */}
            {/* ============================================================== */}
            {activeNav === 'm6' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Left Column: Open Replacement Cases */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs space-y-3">
                  <h2 className="text-base font-bold text-slate-900">
                    M6 · Offene Ersatzfälle ({replacements.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Wählen Sie eine unbesetzte Schicht für das automatische Kandidaten-Ranking.
                  </p>

                  <div className="space-y-2.5">
                    {replacements.map((rc) => (
                      <button
                        key={rc.id}
                        onClick={() => setSelectedReplacementId(rc.id)}
                        className={`w-full text-left p-3.5 rounded-xl border-2 transition-all ${
                          activeReplacement?.id === rc.id
                            ? 'border-[#0D9488] bg-teal-50/40'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold text-sm text-slate-900">
                            {rc.date} · {SHIFT_META[rc.shiftCode].label} ({rc.shiftCode})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              rc.status === 'Besetzt'
                                ? 'bg-emerald-100 text-emerald-800'
                                : rc.status === 'Zusage vorliegend'
                                ? 'bg-teal-600 text-white'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {rc.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600">{rc.triggerReason}</div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          Dringlichkeit: {rc.urgency}
                          {rc.assignedEmployeeName && ` · Besetzt mit: ${rc.assignedEmployeeName}`}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right 2 Columns: Candidate Ranking & Wave Dispatch */}
                {activeReplacement && (
                  <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                      <div>
                        <span className="text-xs font-semibold text-teal-700">{activeReplacement.urgency}</span>
                        <h3 className="text-lg font-bold text-slate-900">
                          Kandidaten-Ranking: {activeReplacement.date} · {SHIFT_META[activeReplacement.shiftCode].label}
                        </h3>
                        <p className="text-xs text-slate-500">
                          Regelprüfung (Ruhezeit ≥ 11h, Qualifikation, Vertrag) bestanden · Ablehnungen führen nie zu
                          Ranking-Malus (M6-R02)
                        </p>
                      </div>

                      {permissions.canManageReplacements && activeReplacement.status !== 'Besetzt' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleSendReplacementWave(activeReplacement, 1)}
                            className="px-3 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                          >
                            Anfragen senden (Welle 1)
                          </button>
                          <button
                            onClick={() => handleSendReplacementWave(activeReplacement, 2)}
                            className="px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold"
                          >
                            Welle 2 öffnen
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-3">
                      {activeReplacement.candidates.map((cand) => (
                        <div
                          key={cand.employeeId}
                          className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                            cand.requestStatus === 'Zugesagt'
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-bold">
                                Score {cand.score}/100
                              </span>
                              <span className="font-bold text-sm text-slate-900">{cand.name}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
                                Welle {cand.wave}
                              </span>
                              {cand.frsScore > 60 && (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold">
                                  ⚠ Belastungshinweis (FRS {cand.frsScore} – M6-R08)
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-600">
                              {cand.qualification} · Ruhezeit: <strong>{cand.restHours}h</strong> · Einsätze Quartal:{' '}
                              <strong>{cand.quarterAssignments}</strong> · Saldo:{' '}
                              <strong>{cand.saldoHours >= 0 ? `+${cand.saldoHours}h` : `${cand.saldoHours}h`}</strong>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span
                              className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                                cand.requestStatus === 'Zugesagt'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : cand.requestStatus === 'Abgelehnt'
                                  ? 'bg-slate-200 text-slate-600'
                                  : cand.requestStatus === 'Angefragt'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {cand.requestStatus}
                            </span>

                            {permissions.canManageReplacements && activeReplacement.status !== 'Besetzt' && (
                              <>
                                {cand.requestStatus !== 'Zugesagt' && (
                                  <button
                                    onClick={() =>
                                      handleSimulateCandidateReply(activeReplacement, cand.employeeId, 'Zugesagt')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg border border-teal-600 text-teal-700 hover:bg-teal-50 text-xs font-semibold"
                                  >
                                    Zusage simulieren
                                  </button>
                                )}
                                <button
                                  onClick={() => handleConfirmReplacementAssignment(activeReplacement, cand)}
                                  className="px-3 py-1.5 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold"
                                >
                                  Zuteilen & bestätigen
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* High FRS Explicit Confirmation Modal (M6-R08) */}
                {highFrsConfirmModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border-2 border-amber-400 max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
                      <div className="flex items-start gap-3">
                        <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            Belastungshinweis bestätigen (M6-R08)
                          </h3>
                          <p className="text-slate-600 mt-1 leading-relaxed">
                            Für <strong>{highFrsConfirmModal.candidate.name}</strong> liegt aktuell ein erhöhter
                            Fatigue-Präventionsindikator (<strong>FRS {highFrsConfirmModal.candidate.frsScore}/100</strong>)
                            vor. Gemäß M4-R03 erfolgt kein automatischer Ausschluss – bitte bestätigen Sie die
                            Zuteilung bewusst.
                          </p>
                        </div>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setHighFrsConfirmModal(null)}
                          className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={() => {
                            const cObj = replacements.find((r) => r.id === highFrsConfirmModal.caseId);
                            if (cObj) {
                              handleConfirmReplacementAssignment(cObj, highFrsConfirmModal.candidate, true);
                            }
                          }}
                          className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                        >
                          Hinweis zur Kenntnis genommen & zuteilen
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M7 – URLAUBSPLANUNG                                            */}
            {/* ============================================================== */}
            {activeNav === 'm7' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">M7 · Urlaubsplanung & Konten</h2>
                    <p className="text-xs text-slate-500">
                      Automatische Prüfung auf gleichzeitige Abwesenheiten (max. {settings.maxSimultaneousVacations}) und
                      Praxisanleitungs-Abdeckung
                    </p>
                  </div>
                  <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
                    {[
                      { id: 'antraege', label: `Anträge (${vacations.length})` },
                      { id: 'konten', label: 'Urlaubskonten' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setM7Tab(t.id as any)}
                        className={`px-3 py-1.5 rounded-md font-semibold ${
                          m7Tab === t.id ? 'bg-[#0B1F3A] text-white' : 'text-slate-600'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {m7Tab === 'antraege' && (
                  <div className="space-y-3">
                    {vacations.map((v) => {
                      const hasOverlap = v.startDate.startsWith('2027-02-1');
                      return (
                        <div
                          key={v.id}
                          className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-slate-900">{v.employeeName}</span>
                              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                {v.startDate} bis {v.endDate} ({v.days} Tage)
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full font-semibold ${
                                  v.status === 'Genehmigt'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : v.status === 'Abgelehnt'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {v.status}
                              </span>
                            </div>
                            {hasOverlap && v.status === 'Offen' && (
                              <div className="text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md inline-block">
                                ⚠ Überschneidung KW 07 (2 Anträge gleichzeitig) · Konfliktfreie Alternative: 22.02.–26.02.2027
                              </div>
                            )}
                            {v.rejectionReason && (
                              <div className="text-rose-700">Ablehnungsgrund (M7-R04): {v.rejectionReason}</div>
                            )}
                          </div>

                          {v.status === 'Offen' && permissions.canApproveVacationsAndSwaps && (
                            <div className="flex gap-2 shrink-0">
                              <button
                                onClick={() => handleVacationDecision(v, 'Genehmigt')}
                                className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white font-semibold"
                              >
                                Genehmigen
                              </button>
                              <button
                                onClick={() => setRejectVacModal(v)}
                                className="px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold"
                              >
                                Ablehnen
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {m7Tab === 'konten' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500">
                          <th className="py-2 px-3">Mitarbeitende</th>
                          <th className="py-2 px-3">Jahresanspruch</th>
                          <th className="py-2 px-3">Genommen</th>
                          <th className="py-2 px-3">Geplant</th>
                          <th className="py-2 px-3">Resturlaub</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {employees.slice(0, 12).map((e) => (
                          <tr key={e.id}>
                            <td className="py-2.5 px-3 font-bold text-slate-900">{e.name}</td>
                            <td className="py-2.5 px-3">{e.vacationTotal} Tage</td>
                            <td className="py-2.5 px-3">{e.vacationUsed} Tage</td>
                            <td className="py-2.5 px-3 text-teal-700 font-semibold">{e.vacationPlanned} Tage</td>
                            <td className="py-2.5 px-3 font-bold">
                              {e.vacationTotal - e.vacationUsed - e.vacationPlanned} Tage
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Vacation Rejection Modal (M7-R04) */}
                {rejectVacModal && (
                  <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
                      <h3 className="text-base font-bold text-slate-900">
                        Urlaubsantrag ablehnen ({rejectVacModal.employeeName})
                      </h3>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Formale Begründung aus Katalog (M7-R04):
                        </label>
                        <select
                          value={vacRejectReason}
                          onChange={(e) => setVacRejectReason(e.target.value)}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                        >
                          <option value="Mindestbesetzung im Zeitraum nicht gewährleistet">
                            Mindestbesetzung im Zeitraum nicht gewährleistet
                          </option>
                          <option value="Maximale gleichzeitige Abwesenheiten (3) überschritten">
                            Maximale gleichzeitige Abwesenheiten (3) überschritten
                          </option>
                          <option value="Praxisanleitungs-Abdeckung nicht gesichert">
                            Praxisanleitungs-Abdeckung nicht gesichert
                          </option>
                        </select>
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setRejectVacModal(null)}
                          className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                        >
                          Abbrechen
                        </button>
                        <button
                          onClick={() => handleVacationDecision(rejectVacModal, 'Abgelehnt', vacRejectReason)}
                          className="px-4 py-2 rounded-lg bg-rose-600 text-white font-semibold"
                        >
                          Ablehnung speichern
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* M8 – BENACHRICHTIGUNGEN & ESKALATION                           */}
            {/* ============================================================== */}
            {activeNav === 'm8' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-slate-900">M8 · Benachrichtigungen & Lesebestätigungen</h2>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {['Alle', 'Ungelesen', 'Kritisch', 'Ersatz', 'Planänderung', 'Urlaub'].map((f) => (
                        <button
                          key={f}
                          onClick={() => setNotifFilter(f)}
                          className={`px-2.5 py-1 rounded-lg font-semibold ${
                            notifFilter === f ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {notifications
                      .filter((n) => {
                        if (notifFilter === 'Alle') return true;
                        if (notifFilter === 'Ungelesen') return !n.read;
                        return n.category === notifFilter;
                      })
                      .map((n) => (
                        <div
                          key={n.id}
                          className={`p-4 rounded-xl border text-xs space-y-2 ${
                            !n.read ? 'border-teal-300 bg-teal-50/30' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                              {n.category}
                            </span>
                            <span className="text-slate-400">{n.timestamp}</span>
                          </div>
                          <div className="font-bold text-sm text-slate-900">{n.title}</div>
                          <p className="text-slate-600">{n.message}</p>
                          {n.escalationLevel && (
                            <div className="text-[11px] text-amber-800 font-semibold">{n.escalationLevel}</div>
                          )}
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                            <span className="text-[11px] text-slate-400">
                              Lockscreen-Vorschau (M8-R01): „{n.pushPreviewNeutral}“
                            </span>
                            {n.readReceiptRequired && !n.readConfirmedAt ? (
                              <button
                                onClick={async () => {
                                  const upd = { ...n, read: true, readConfirmedAt: SIMULATED_NOW };
                                  setNotifications((prev) => prev.map((x) => (x.id === n.id ? upd : x)));
                                  try {
                                    await setDoc(getSharedDoc('notifications', n.id), upd);
                                    await appendAudit(
                                      'M8 Benachrichtigungen',
                                      `Lesebestätigung erteilt (M8-R04): ${n.title}`
                                    );
                                  } catch (e) {
                                    console.warn(e);
                                  }
                                }}
                                className="px-3 py-1 rounded bg-[#0D9488] text-white font-semibold"
                              >
                                Lesebestätigung senden (M8-R04)
                              </button>
                            ) : (
                              <span className="text-emerald-700 font-semibold">
                                {n.readConfirmedAt ? `✓ Bestätigt (${n.readConfirmedAt})` : 'Gelesen'}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Right Column: Quiet Hours & Privacy Push Simulator */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4 text-xs">
                  <h3 className="text-base font-bold text-slate-900">Ruhezeit & Datenschutz-Push</h3>
                  <div className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-slate-900">Ruhezeit-Modus (22:00–07:00)</div>
                      <div className="text-slate-500">Nur kritische Eskalationen durchlassen</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.quietHoursEnabled}
                      onChange={async (e) => {
                        const upd = { ...settings, quietHoursEnabled: e.target.checked };
                        setSettings(upd);
                        try {
                          await setDoc(getSharedDoc('stationSettings', upd.id), upd);
                        } catch (err) {
                          console.warn(err);
                        }
                      }}
                      className="w-4 h-4 accent-teal-600"
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-slate-900 text-slate-100 space-y-2">
                    <div className="text-[10px] uppercase tracking-wider text-teal-400 font-bold">
                      Sperrbildschirm-Vorschau (M8-R01)
                    </div>
                    <div className="font-semibold text-sm">Schichtwerk Mobile</div>
                    <p className="text-slate-300">
                      „Schichtwerk: Neue dringende Dienstplan-Information für Ihre Station.“
                    </p>
                    <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-800">
                      Datenschutzprüfung bestanden: Keine Klarnamen, keine Krankheits- oder Gesundheitsdaten auf dem
                      Sperrbildschirm.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* M9 – DIENSTTAUSCH                                              */}
            {/* ============================================================== */}
            {activeNav === 'm9' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">M9 · Diensttausch & Selbstorganisation</h2>
                    <p className="text-xs text-slate-500">
                      Synchronisiert mit Schichtwerk Mobile · Automatische Prüfung auf Ruhezeit, Qualifikation &
                      Stundenkonto
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 bg-slate-50 px-3 py-2 rounded-lg border border-slate-200">
                    <input
                      type="checkbox"
                      checked={settings.autoApproveValidSwaps}
                      onChange={async (e) => {
                        const upd = { ...settings, autoApproveValidSwaps: e.target.checked };
                        setSettings(upd);
                        try {
                          await setDoc(getSharedDoc('stationSettings', upd.id), upd);
                        } catch (err) {
                          console.warn(err);
                        }
                      }}
                      className="w-4 h-4 accent-teal-600"
                    />
                    Selbstorganisation: regelkonforme Tausche automatisch freigeben (M9-R02)
                  </label>
                </div>

                <div className="space-y-3">
                  {swaps.map((sw) => (
                    <div
                      key={sw.id}
                      className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {sw.requesterName} ({sw.requesterShift}) ↔ {sw.targetName} ({sw.targetShift})
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">{sw.date}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-semibold ${
                              sw.status === 'Genehmigt'
                                ? 'bg-emerald-100 text-emerald-800'
                                : sw.status === 'Abgelehnt'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            {sw.status}
                          </span>
                        </div>
                        <div className="text-emerald-700 font-medium">✓ {sw.ruleSummary}</div>
                      </div>

                      {permissions.canApproveVacationsAndSwaps &&
                        (sw.status === 'Prüfung Leitung' || sw.status === 'Wartet auf Partner') && (
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleSwapDecision(sw, 'Genehmigt')}
                              className="px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white font-semibold"
                            >
                              Genehmigen
                            </button>
                            <button
                              onClick={() => handleSwapDecision(sw, 'Abgelehnt')}
                              className="px-3.5 py-2 rounded-lg border border-slate-300 text-slate-700 font-semibold"
                            >
                              Ablehnen
                            </button>
                          </div>
                        )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* M10 – BERICHTE & ANALYTICS                                     */}
            {/* ============================================================== */}
            {activeNav === 'm10' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">M10 · Berichte & Analytics</h2>
                    <p className="text-xs text-slate-500">
                      Aggregierte Steuerung ohne Einzelpersonen-Krankheitsstatistiken (M10-R02) · Jeder Export wird
                      protokolliert (M10-R04)
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['CSV', 'XLSX', 'PDF'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        onClick={() => handleExportReport(fmt)}
                        className="px-3 py-2 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        {fmt}-Export
                      </button>
                    ))}
                  </div>
                </div>

                {/* Report Tabs */}
                <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 text-xs">
                  {[
                    { id: 'fairness', label: 'Fairness & Verteilung' },
                    { id: 'besetzung', label: 'Besetzung (Soll vs. Ist)' },
                    { id: 'belastung', label: 'Belastungstrend (n ≥ 5)' },
                    { id: 'abwesenheit', label: 'Abwesenheit & Ersatz' },
                    { id: 'stabilitaet', label: 'Planstabilität (< 72h)' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setM10Tab(t.id as any)}
                      className={`px-3 py-1.5 rounded-lg font-semibold ${
                        m10Tab === t.id ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {m10Tab === 'fairness' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="text-slate-500">Fairness-Index (Gini-basiert)</div>
                      <div className="text-3xl font-bold text-teal-700 mt-1">82 / 100</div>
                      <div className="text-slate-600 mt-1">Gini-Koeffizient: 0,14 (sehr ausgewogen)</div>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="text-slate-500">Nachtdienste pro 1,0 VK (Januar)</div>
                      <div className="text-3xl font-bold text-slate-900 mt-1">3,4 Nächte</div>
                      <div className="text-slate-600 mt-1">Bandbreite: 3 bis 4 Nächte (ohne Befreite)</div>
                    </div>
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="text-slate-500">Wochenenddienste pro 1,0 VK</div>
                      <div className="text-3xl font-bold text-slate-900 mt-1">2,0 WE</div>
                      <div className="text-slate-600 mt-1">Mindestens 2 freie Wochenenden garantiert</div>
                    </div>
                  </div>
                )}

                {m10Tab === 'besetzung' && (
                  <div className="p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                    <div className="font-bold text-sm text-slate-900">Besetzungsgrad Januar 2027: 97,4%</div>
                    <p className="text-slate-600">
                      Von 279 geplanten Schichten im Januar 2027 sind 272 regulär besetzt und 3 im aktiven
                      Ersatzprozess.
                    </p>
                  </div>
                )}

                {m10Tab === 'belastung' && (
                  <div className="p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                    <div className="font-bold text-sm text-slate-900">
                      Aggregierter Belastungstrend Station 4B (n = 20 · M10-R01)
                    </div>
                    <p className="text-slate-600">
                      Ø FRS-Verlauf über 6 Wochen: KW 50 (31) → KW 51 (33) → KW 52 (36) → KW 01 (34) → KW 02 (34) →
                      KW 03 (34).
                    </p>
                  </div>
                )}

                {m10Tab === 'abwesenheit' && (
                  <div className="p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                    <div className="font-bold text-sm text-slate-900">
                      Aggregierte Ausfallquote & Reaktionszeit (M10-R02: keine Einzelpersonen-Auswertung)
                    </div>
                    <p className="text-slate-600">
                      Stationsweite Ausfallquote Januar: 4,8% · Durchschnittliche Besetzungsdauer bei Ersatzfällen: 42
                      Minuten.
                    </p>
                  </div>
                )}

                {m10Tab === 'stabilitaet' && (
                  <div className="p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                    <div className="font-bold text-sm text-slate-900">Planstabilität (&lt; 72h Änderungen · M2-R08)</div>
                    <p className="text-slate-600">
                      Nur 3,2% aller Dienste im Januar 2027 wurden kurzfristig (&lt; 72h vor Dienstbeginn) angepasst.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ============================================================== */}
            {/* PLATTFORM: REGELWERK, SANDBOX, WORKFLOW, ROLLEN & AUDIT        */}
            {/* ============================================================== */}
            {activeNav === 'compliance' && (
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Plattform · Regel- & Compliance-Engine ({settings.rulesetVersion})
                    </h2>
                    <p className="text-xs text-slate-500">
                      Vier-Augen-Freigabe (Admin → PDL → Personalvertretung) · Revisionssicheres Audit-Protokoll
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {[
                      { id: 'regeln', label: 'Aktives Regelwerk' },
                      { id: 'sandbox', label: 'Regel testen (Sandbox)' },
                      { id: 'workflow', label: '4-Augen-Freigabe' },
                      { id: 'rollen', label: 'Rollenmatrix (Anhang A)' },
                      { id: 'audit', label: `Audit-Protokoll (${auditLog.length})` },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setComplianceTab(t.id as any)}
                        className={`px-3 py-1.5 rounded-lg font-semibold ${
                          complianceTab === t.id ? 'bg-[#0B1F3A] text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {complianceTab === 'regeln' && (
                  <div className="space-y-3">
                    {rules.map((r) => (
                      <div
                        key={r.id}
                        className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[11px]">
                              {r.code}
                            </span>
                            <span className="font-bold text-sm text-slate-900">{r.name}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-semibold ${
                                r.severity.startsWith('Hart')
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {r.severity}
                            </span>
                          </div>
                          <p className="text-slate-600 mt-1">{r.description}</p>
                        </div>
                        <div className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-800 shrink-0">
                          {r.parameterValue}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {complianceTab === 'sandbox' && (
                  <div className="max-w-xl p-5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-4 text-xs">
                    <h3 className="text-base font-bold text-slate-900">
                      Interaktive Regel-Sandbox: Schichtwechsel prüfen
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tag 1 (Dienstende)</label>
                        <select
                          value={sandboxPrev}
                          onChange={(e) => setSandboxPrev(e.target.value as ShiftCode)}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                        >
                          <option value="F">Frühdienst (06:00–14:15)</option>
                          <option value="S">Spätdienst (13:45–22:00)</option>
                          <option value="N">Nachtdienst (21:30–06:30)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tag 2 (Dienstbeginn)</label>
                        <select
                          value={sandboxNext}
                          onChange={(e) => setSandboxNext(e.target.value as ShiftCode)}
                          className="w-full border border-slate-300 rounded-lg px-3 py-2 bg-white"
                        >
                          <option value="F">Frühdienst (06:00–14:15)</option>
                          <option value="S">Spätdienst (13:45–22:00)</option>
                          <option value="N">Nachtdienst (21:30–06:30)</option>
                        </select>
                      </div>
                    </div>

                    {(() => {
                      const res = checkTransitionRule(sandboxPrev, sandboxNext);
                      return (
                        <div
                          className={`p-4 rounded-xl border ${
                            res.valid
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                              : 'bg-rose-50 border-rose-300 text-rose-950'
                          }`}
                        >
                          <div className="font-bold text-sm mb-1">
                            {res.valid
                              ? `✓ Zulässig · Ruhezeit ${res.restHours.toFixed(2)} Std.`
                              : `✕ Blockiert (${res.ruleCode}) · Ruhezeit nur ${res.restHours.toFixed(2)} Std.`}
                          </div>
                          <p>{res.explanation}</p>
                        </div>
                      );
                    })()}
                  </div>
                )}

                {complianceTab === 'workflow' && (
                  <div className="space-y-4 text-xs">
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
                      <div className="font-bold text-sm text-slate-900">
                        Vier-Augen-Versionierungsworkflow (RS-2027.2 Entwurf)
                      </div>
                      <p className="text-slate-600">
                        Änderungen an Arbeitszeit- oder Fatigue-Parametern durchlaufen verpflichtend: 1. Entwurf
                        (Administration) → 2. Fachliche Zustimmung (Pflegedienstleitung) → 3. Mitbestimmung
                        (Personalvertretung / Betriebsrat).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={async () => {
                            const upd = { ...settings, rulesetVersion: 'RS-2027.2', rulesetStatus: 'Entwurf' as const };
                            setSettings(upd);
                            await appendAudit('Regelwerk', 'Neuer Regelwerks-Entwurf RS-2027.2 erstellt');
                            showToast('info', 'Entwurf RS-2027.2 angelegt.');
                          }}
                          className="px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                        >
                          1. Entwurf anlegen (Admin)
                        </button>
                        <button
                          disabled={!permissions.canApproveRulesetPDL}
                          onClick={async () => {
                            const upd = { ...settings, rulesetStatus: 'PDL freigegeben' as const };
                            setSettings(upd);
                            await appendAudit('Regelwerk', 'Fachliche Zustimmung PDL erteilt');
                            showToast('success', 'PDL-Zustimmung erteilt.');
                          }}
                          className="px-3 py-2 rounded-lg bg-indigo-600 disabled:opacity-40 text-white font-semibold"
                        >
                          2. Zustimmung PDL
                        </button>
                        <button
                          disabled={!permissions.canCoDetermineRulesetBR}
                          onClick={async () => {
                            const upd = { ...settings, rulesetStatus: 'Mitbestimmung erteilt' as const };
                            setSettings(upd);
                            await appendAudit('Regelwerk', 'Mitbestimmung Personalvertretung erteilt');
                            showToast('success', 'Mitbestimmung Personalrat protokolliert.');
                          }}
                          className="px-3 py-2 rounded-lg bg-amber-600 disabled:opacity-40 text-white font-semibold"
                        >
                          3. Mitbestimmung Personalrat
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {complianceTab === 'rollen' && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                          <th className="py-2.5 px-3">Rolle</th>
                          <th className="py-2.5 px-3">Dienstplan (M2)</th>
                          <th className="py-2.5 px-3">Verträge (M1)</th>
                          <th className="py-2.5 px-3">Vertr. Wünsche (M3-R07)</th>
                          <th className="py-2.5 px-3">Fatigue (M4)</th>
                          <th className="py-2.5 px-3">Abwesenheit (M5-R01)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {[
                          ['Stationsleitung / Stellv. (i. V.)', 'Vollzugriff', 'Lesen', 'Ja (Station)', 'Einzel + Team', 'Kategorie (ohne Diagnose)'],
                          ['Pflegedienstleitung (PDL)', 'Lesen (4 Stationen)', 'Lesen', 'Nein (gesperrt)', 'Nur aggregiert n ≥ 5', 'Aggregiert'],
                          ['Pflegedirektion', 'Aggregiert', 'Nein', 'Nein (gesperrt)', 'Nur aggregiert n ≥ 5', 'Aggregiert'],
                          ['Personalabteilung', 'Lesen', 'Vollzugriff (M1-R06)', 'Nein (gesperrt)', 'Nein', 'Nur Kategorie'],
                          ['Personalvertretung', 'Lesen', 'Lesen', 'Nein', 'Nur aggregiert n ≥ 5', 'Aggregiert'],
                          ['Datenschutz (DSB)', 'Audit-Metadaten', 'Audit-Metadaten', 'Nein (gesperrt)', 'Nur Prüfnachweis', 'Null Gesundheitsinhalt'],
                          ['Administration', 'Systemparameter', 'Konten/Rollen', 'Nein (M3-R07)', 'Nein', 'Nein'],
                        ].map((row) => (
                          <tr key={row[0]}>
                            {row.map((cell, i) => (
                              <td key={i} className={`py-2.5 px-3 ${i === 0 ? 'font-bold text-slate-900' : 'text-slate-600'}`}>
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {complianceTab === 'audit' && (
                  <div className="space-y-3 text-xs">
                    <input
                      type="text"
                      value={auditSearch}
                      onChange={(e) => setAuditSearch(e.target.value)}
                      placeholder="Audit-Protokoll durchsuchen (Akteur, Modul, Aktion)..."
                      className="w-full max-w-md border border-slate-300 rounded-lg px-3 py-2"
                    />
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                            <th className="py-2 px-3">Zeitstempel</th>
                            <th className="py-2 px-3">Akteur / Rolle</th>
                            <th className="py-2 px-3">Modul</th>
                            <th className="py-2 px-3">Aktion & Details</th>
                            <th className="py-2 px-3">Integritäts-Hash</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {auditLog
                            .filter(
                              (a) =>
                                a.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
                                a.actorName.toLowerCase().includes(auditSearch.toLowerCase()) ||
                                a.module.toLowerCase().includes(auditSearch.toLowerCase())
                            )
                            .map((a) => (
                              <tr key={a.id}>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{a.timestamp}</td>
                                <td className="py-2.5 px-3 font-bold text-slate-900">
                                  {a.actorName} <span className="font-normal text-slate-500">({a.actorRole})</span>
                                </td>
                                <td className="py-2.5 px-3">{a.module}</td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-800">{a.action}</div>
                                  {a.details && <div className="text-slate-500">{a.details}</div>}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-teal-700">{a.hash}</td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </main>

          {/* PDL Cross-Station Support Modal */}
          {supportRequestStation && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
              <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
                <h3 className="text-base font-bold text-slate-900">
                  Stationsübergreifende Unterstützung anfragen ({supportRequestStation})
                </h3>
                <p className="text-slate-600">
                  Anfrage an Springerpool / Station 3A für Frühdienst 13.01.2027 auslösen?
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => setSupportRequestStation(null)}
                    className="px-4 py-2 rounded-lg border border-slate-300 font-semibold"
                  >
                    Abbrechen
                  </button>
                  <button
                    onClick={async () => {
                      await appendAudit(
                        'PDL Bereichssteuerung',
                        `Stationsübergreifende Unterstützung angefragt für ${supportRequestStation}`
                      );
                      setSupportRequestStation(null);
                      showToast('success', 'Unterstützungsanfrage an Springerpool & Station 3A versendet.');
                    }}
                    className="px-4 py-2 rounded-lg bg-[#0D9488] text-white font-semibold"
                  >
                    Anfrage absenden
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Persistent Footer */}
          <footer className="bg-white border-t border-slate-200 px-6 py-3 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>
              Beispieldaten – keine realen Mitarbeiterdaten · Prototyp – persönliche, unabhängige Projektinitiative von
              Adam Marzouki (kein zertifiziertes Medizinprodukt / kein Produktivsystem).
            </span>
            <span className="font-mono text-slate-400">Schichtwerk Web v4.2 · Shared State: schichtwerk_state_v1</span>
          </footer>
        </div>
      </div>
    </div>
  );
}