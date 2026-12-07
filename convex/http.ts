import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verifyStripeSignature } from "./stripeSignature";

const http = httpRouter();

type StripeEvent = {
  type: string;
  data: { object: Record<string, unknown> };
};

// Stripe tells us here about every payment and subscription change; set the
// endpoint to <convex site url>/stripe/webhook with these events: 
// checkout.session.completed, customer.subscription.created,
// customer.subscription.updated, customer.subscription.deleted.
http.route({
  path: "/stripe/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!secret) return new Response("Webhook not configured", { status: 503 });
    const payload = await request.text();
    const valid = await verifyStripeSignature(payload, request.headers.get("stripe-signature"), secret, Math.floor(Date.now() / 1000));
    if (!valid) return new Response("Bad signature", { status: 400 });

    let event: StripeEvent;
    try {
      event = JSON.parse(payload) as StripeEvent;
    } catch {
      return new Response("Bad body", { status: 400 });
    }

    const object = event.data.object;
    if (event.type === "checkout.session.completed") {
      const subscription = typeof object.subscription === "string" ? object.subscription : null;
      const userId = typeof object.client_reference_id === "string" ? object.client_reference_id : undefined;
      if (subscription) await ctx.runAction(internal.billing.syncCheckout, { subscriptionId: subscription, userId });
    } else if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      await ctx.runAction(internal.billing.applyStripeSubscription, { subscriptionJson: JSON.stringify(object) });
    }
    // Anything else is acknowledged and ignored.
    return new Response("ok", { status: 200 });
  }),
});

export default http;
