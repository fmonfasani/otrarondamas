import type { Config } from "@react-router/dev/config";

export default {
  appDirectory: "app",
  ssr: true,
  // nginx terminates TLS and proxies to the web container over http, so the server sees
  // http://app.wapsell.com while the browser sends Origin https://app.wapsell.com. React Router's
  // CSRF check (throwIfPotentialCSRFAttack) then rejects every form action with 400 "Bad Request".
  // Allowing our own public host keeps the check for every other origin.
  // SSD-IAM-003: Wapsell Negocios answers on its own site with the same server.
  allowedActionOrigins: ["app.wapsell.com", "negocios.wapsell.com"],
} satisfies Config;
