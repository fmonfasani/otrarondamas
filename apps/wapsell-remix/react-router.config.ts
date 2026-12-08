import type { Config } from "@react-router/dev/config";

export default {
  appDirectory: "app",
  ssr: true,
  // nginx terminates TLS and proxies to the web container over http, so the server sees
  // http://app.wapsell.com while the browser sends Origin https://app.wapsell.com. React Router's
  // CSRF check (throwIfPotentialCSRFAttack) then rejects every form action with 400 "Bad Request".
  // Allowing our own public host keeps the check for every other origin.
  allowedActionOrigins: ["app.wapsell.com"],
} satisfies Config;
