import type {
  TourKind,
  BuilderMode,
  DeviceTarget,
  EventName,
  Frequency,
  IdentitySource,
  Placement,
  TipCorners,
  TipFont,
  TipProgress,
  TipStyle,
  TriggerType,
} from "./enums";
import type { PublishIssue } from "./publish-rules";

/** Consistent error envelope returned by every API route. */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ApiErrorDetail[] | PublishIssue[];
  };
}

export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "PUBLISH_VALIDATION_FAILED"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "RATE_LIMITED"
  | "BUILDER_PASS_INVALID"
  | "AI_NOT_CONFIGURED"
  | "AI_FAILED"
  | "APPROVAL_REQUIRED"
  | "APPROVAL_SELF"
  | "WEBHOOK_FAILED"
  | "INTERNAL_ERROR";

export interface ApiErrorDetail {
  path: string;
  message: string;
}

/** Step as delivered to the SDK: only what the runtime needs. */
export interface PublicTourStep {
  id: string;
  stepOrder: number;
  title: string;
  description: string;
  cssSelector: string;
  pageUrl: string;
  placement: Placement;
  nextButtonLabel: string;
  backButtonLabel: string;
  allowSkip: boolean;
  /** Go to the next step when the visitor clicks the highlighted element. */
  advanceOnClick?: boolean;
  /** Show only on desktop or only on phones. */
  device?: DeviceTarget;
  /** A/B test text, used for visitors in group B (empty = main text). */
  titleB?: string;
  descriptionB?: string;
  /** Arabic text, used when the page is in Arabic (empty = main text). */
  titleAr?: string;
  descriptionAr?: string;
  /** Banners: where the button goes. */
  linkUrl?: string;
}

export interface PublicTour {
  id: string;
  version: number;
  name: string;
  triggerType: TriggerType;
  frequency: Frequency;
  startUrl: string;
  /** Desktop/mobile targeting, checked in the browser (width ≥ DESKTOP_MIN_WIDTH = desktop). */
  device?: DeviceTarget;
  /** TOUR (default), BANNER or HOTSPOT. */
  kind?: TourKind;
  /** Split visitors between main and "B" text. */
  abTest?: boolean;
  /** Ask "Was this helpful?" on the last step. */
  askFeedback?: boolean;
  /** How long to wait for each step's element. */
  waitMs?: number;
  steps: PublicTourStep[];
}

/** Project-wide settings the SDK needs. */
export interface PublicTipTheme {
  style: TipStyle;
  corners: TipCorners;
  progress: TipProgress;
  font: TipFont;
  backdrop: boolean;
}

export interface PublicSettings {
  maxAutoToursPerVisit: number | null;
  themeColor: string | null;
  tip?: PublicTipTheme;
  /** Show the "?" button listing this page's tours. */
  helpButton?: boolean;
  /** Also send tour moments to GA4 with gtag(). */
  ga4?: boolean;
  /** Data layer event names that count as goals. Only the name is ever sent back. */
  goals?: string[];
  /** Onboarding checklist for logged-in visitors (items come from /checklist). */
  checklist?: { title: string } | null;
}

/** Where the SDK reads the logged-in user's id, if the project configured it. */
export interface PublicIdentityConfig {
  source: Exclude<IdentitySource, "NONE">;
  key: string;
}

export interface PublicToursResponse {
  tours: PublicTour[];
  identity: PublicIdentityConfig | null;
  settings?: PublicSettings;
}

export interface VisitResponse {
  /** Opaque hashed key; the SDK attaches it to analytics so the server can count showings. */
  visitorKey: string;
  /** Automatic tours this visitor may see in this visit (audience, timing and dates applied). */
  eligibleTourIds: string[];
}

export interface InstallInstructions {
  publicKey: string;
  sdkUrl: string;
  snippet: string;
  allowedOrigins: string[];
  cspDirectives: string[];
  builderQueryParam: string;
}

export interface BuilderPassResponse {
  id: string;
  mode: BuilderMode;
  launchUrl: string;
  expiresAt: string;
  keepOn: boolean;
}

/** A builder that stays on in one browser (dashboard list, so it can be switched off). */
export interface KeptBuilderSession {
  id: string;
  targetOrigin: string;
  mode: BuilderMode;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
}

export interface BuilderRedeemResponse {
  accessToken: string;
  expiresAt: string;
  /** Store the token so the builder stays on in this browser (not just this tab). */
  keepOn: boolean;
  mode: BuilderMode;
  tourId: string | null;
  project: { id: string; name: string; publicKey: string };
}

/** A validated analytics event (output of analyticsEventSchema). */
export interface AnalyticsEventPayload {
  clientEventId: string;
  tourId: string;
  tourVersion: number;
  stepId?: string;
  stepOrder?: number;
  anonymousVisitorId: string;
  sessionId: string;
  eventName: EventName;
  /** Already sanitised to origin + pathname. */
  currentUrl: string;
  timestamp: number;
  errorCode?: string;
  visitorKey?: string;
  variant?: "A" | "B";
  value?: 1 | -1;
}
