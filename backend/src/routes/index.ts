import { Router } from "express";
import { requireScanner } from "../middlewares/scanner.middleware.ts";
import healthRoutes from "./health.routes.ts";
import mapsRoutes from "./maps.routes.ts";
import paymentRoutes from "./payment.routes.ts";
import accountRoutes from "./account.routes.ts";
import eventRoutes from "./event.routes.ts";
import ticketRoutes from "./ticket.routes.ts";
import checkinRoutes from "./checkin.routes.ts";
import otpRoutes from "./otp.routes.ts";
import notificationRoutes from "./notification.routes.ts";
import moderationRoutes from "./moderation.routes.ts";
import mediaRoutes from "./media.routes.ts";
import payoutRoutes from "./payout.routes.ts";
import staffRoutes from "./staff.routes.ts";
import eventSubmissionOtpRoutes from "./event-submission-otp.routes.ts";
import organizerTermsRoutes from "./organizer-terms.routes.ts";
import organizerRoutes from "./organizer.routes.ts";
import seoRoutes from "./seo.routes.ts";
import adminWhatsAppRoutes from "./admin-whatsapp.routes.ts";
import { requireAuth, requireRegisteredUser } from "../middlewares/auth.middleware.ts";

const apiRouter = Router();

/**
 * Anonymous reads of public pages may be cached briefly by the browser, so moving
 * between pages does not refetch the same data. Event data stays short (seat counts
 * change; checkout always re-checks on the server); site content changes rarely.
 * Requests with an Authorization header are never cached (they can include drafts).
 */
function publicCacheSeconds(method: string, path: string): number {
  if (method !== "GET") return 0;
  if (path === "/events" || /^\/events\/[^/]+$/.test(path)) return 30;
  if (path === "/blogs" || /^\/site-settings\/[^/]+$/.test(path)) return 300;
  return 0;
}

// Default-deny access to application data, including future routes. The public
// event catalog and published event details are available before sign-in; getting
// tickets still requires an authenticated account.
apiRouter.use(async (req, res, next) => {
  const path = req.path.replace(/\/+$/, "").toLowerCase();
  const maxAge = req.headers.authorization ? 0 : publicCacheSeconds(req.method, path);
  res.setHeader(
    "Cache-Control",
    maxAge > 0
      ? `public, max-age=${maxAge}, stale-while-revalidate=${maxAge}`
      : "private, no-store",
  );
  res.vary("Authorization");
  const infrastructure =
    (req.method === "GET" && path === "/health") ||
    (req.method === "GET" && path === "/events") ||
    // A single public event page. Drafts, private events and suspended
    // organizers are still hidden by getEvent for anonymous callers.
    (req.method === "GET" && /^\/events\/[^/]+$/.test(path)) ||
    (req.method === "GET" && path === "/seo/sitemap.xml") ||
    (req.method === "GET" && /^\/events\/[^/]+$/.test(path)) ||
    (req.method === "GET" && path === "/media/url") ||
    (req.method === "GET" && path === "/resolve-map-url") ||
    (req.method === "GET" && path === "/blogs") ||
    (req.method === "GET" && path.startsWith("/site-settings/")) ||
    (req.method === "GET" && ["/webhook/payment", "/payment/webhook"].includes(path)) ||
    (req.method === "POST" &&
      ["/otp/send", "/otp/verify", "/webhook/payment", "/payment/webhook"].includes(path));
  if (infrastructure) return next();
  // Gate staff scan with a staff link instead of an account. Only the scanner takes one.
  if (path === "/checkins" || path.startsWith("/checkins/")) return requireScanner(req, res, next);
  return requireAuth(req, res, () => requireRegisteredUser(req, res, next));
});

apiRouter.use(healthRoutes);
apiRouter.use(mapsRoutes);
apiRouter.use(paymentRoutes);
apiRouter.use(accountRoutes);
apiRouter.use(eventRoutes);
apiRouter.use(ticketRoutes);
apiRouter.use(checkinRoutes);
apiRouter.use(otpRoutes);
apiRouter.use(notificationRoutes);
apiRouter.use(moderationRoutes);
apiRouter.use(mediaRoutes);
apiRouter.use(payoutRoutes);
apiRouter.use(staffRoutes);
apiRouter.use(eventSubmissionOtpRoutes);
apiRouter.use(organizerTermsRoutes);
apiRouter.use(organizerRoutes);
apiRouter.use(seoRoutes);
apiRouter.use(adminWhatsAppRoutes);

export default apiRouter;
