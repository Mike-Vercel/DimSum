-- Print computer silent during service: the owners are alerted once per outage.
ALTER TABLE "print_agents" ADD COLUMN "offlineAlertAt" TIMESTAMP(3);
