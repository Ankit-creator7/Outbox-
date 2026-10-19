// ─────────────────────────────────────────────────────────────────────────────
// Demo Data Store for Cloud Deployment (Vercel) & Offline Previews
// ─────────────────────────────────────────────────────────────────────────────

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  avatarUrl: string;
}

export interface DemoSender {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  maxEmailsPerHour: number;
  createdAt: string;
  rateLimit: {
    currentCount: number;
    maxPerHour: number;
    remaining: number;
  };
}

export interface DemoEmail {
  id: string;
  campaignId: string;
  senderId: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  body: string;
  status: "PENDING" | "SCHEDULED" | "SENDING" | "SENT" | "FAILED" | "RATE_LIMITED";
  idempotencyKey: string;
  bullmqJobId?: string | null;
  sentAt?: string | null;
  scheduledAt?: string | null;
  createdAt: string;
  sender?: {
    displayName: string;
    email: string;
  };
  campaign?: {
    name: string;
    scheduledAt: string;
  };
}

export const demoUser: DemoUser = {
  id: "fcb88a6a-56d6-448c-9727-01308b2506b7",
  name: "Oliver Brown",
  email: "oliver.brown@domain.io",
  avatarUrl: "https://api.dicebear.com/7.x/avataaars/svg?seed=Oliver",
};

export let demoSenders: DemoSender[] = [
  {
    id: "ad4e029e-56b9-46af-bd19-77f8752f6067",
    userId: demoUser.id,
    email: "oliver.brown@domain.io",
    displayName: "Oliver Brown",
    smtpHost: "smtp.gmail.com",
    smtpPort: 587,
    smtpUser: "oliver",
    smtpPass: "pass",
    maxEmailsPerHour: 50,
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    rateLimit: {
      currentCount: 12,
      maxPerHour: 50,
      remaining: 38,
    },
  },
  {
    id: "0689602a-1aa8-47a1-8e40-7cca24735ee6",
    userId: demoUser.id,
    email: "ukmjoyqkehxizmmn@ethereal.email",
    displayName: "Test Mailbox #1",
    smtpHost: "smtp.ethereal.email",
    smtpPort: 587,
    smtpUser: "ukmjoyqkehxizmmn@ethereal.email",
    smtpPass: "6vbFWApeDekw7kxEyd",
    maxEmailsPerHour: 20,
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    rateLimit: {
      currentCount: 4,
      maxPerHour: 20,
      remaining: 16,
    },
  },
  {
    id: "5a37bac5-eec4-4874-a8d4-76fb6b716c71",
    userId: demoUser.id,
    email: "kazsilayf2tdpufp@ethereal.email",
    displayName: "Active Outreach #2",
    smtpHost: "smtp.ethereal.email",
    smtpPort: 587,
    smtpUser: "kazsilayf2tdpufp@ethereal.email",
    smtpPass: "jSVtNP69pcb5msGhGz",
    maxEmailsPerHour: 20,
    createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
    rateLimit: {
      currentCount: 18,
      maxPerHour: 20,
      remaining: 2,
    },
  },
];

export let demoEmails: DemoEmail[] = [
  // Scheduled emails
  {
    id: "sch-001",
    campaignId: "camp-01",
    senderId: demoSenders[0].id,
    recipientEmail: "alex.carter@techflow.io",
    recipientName: "Alex Carter",
    subject: "Re: Scaling cold outbound infrastructure without cron delays",
    body: "<p>Hi Alex,</p><p>Wanted to follow up on your architecture post. We engineered Outbox to completely eliminate database cron polling using Redis BullMQ delayed jobs.</p><p>Best regards,<br/>Oliver</p>",
    status: "SCHEDULED",
    idempotencyKey: "sha256-e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    bullmqJobId: "bull:email:1001",
    scheduledAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    sender: {
      displayName: demoSenders[0].displayName,
      email: demoSenders[0].email,
    },
    campaign: {
      name: "Q4 Engineering Outbound",
      scheduledAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
    },
  },
  {
    id: "sch-002",
    campaignId: "camp-01",
    senderId: demoSenders[0].id,
    recipientEmail: "sarah.jenkins@acmehealth.com",
    recipientName: "Sarah Jenkins",
    subject: "Streamlining multi-tenant email queues with Redis BullMQ",
    body: "<p>Hello Sarah,</p><p>We saw Acme Health's recent expansion. Our scheduler guarantees non-blocking per-sender hourly quotas so high-volume senders never stall urgent sends.</p><p>Cheers,<br/>Oliver</p>",
    status: "SCHEDULED",
    idempotencyKey: "sha256-a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
    bullmqJobId: "bull:email:1002",
    scheduledAt: new Date(Date.now() + 1000 * 60 * 20).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    sender: {
      displayName: demoSenders[0].displayName,
      email: demoSenders[0].email,
    },
    campaign: {
      name: "Q4 Engineering Outbound",
      scheduledAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
    },
  },
  {
    id: "sch-003",
    campaignId: "camp-01",
    senderId: demoSenders[0].id,
    recipientEmail: "david.kim@vanguardlogic.org",
    recipientName: "David Kim",
    subject: "Partnership Inquiry — High-throughput queue architecture",
    body: "<p>Hi David,</p><p>Would love to share insights on our two-layer restart idempotency defense (Redis SET NX + Postgres UNIQUE key).</p><p>Best,<br/>Oliver</p>",
    status: "SCHEDULED",
    idempotencyKey: "sha256-b2c3d4e5f6a17890123456789abcdef0123456789abcdef0123456789abcdef1",
    bullmqJobId: "bull:email:1003",
    scheduledAt: new Date(Date.now() + 1000 * 60 * 30).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    sender: {
      displayName: demoSenders[0].displayName,
      email: demoSenders[0].email,
    },
    campaign: {
      name: "Q4 Engineering Outbound",
      scheduledAt: new Date(Date.now() + 1000 * 60 * 15).toISOString(),
    },
  },
  {
    id: "sch-004",
    campaignId: "camp-02",
    senderId: demoSenders[1].id,
    recipientEmail: "elena.rostova@cloudscale.net",
    recipientName: "Elena Rostova",
    subject: "Quick question regarding your outbound deliverability",
    body: "<p>Hi Elena,</p><p>Reaching out to see how CloudScale manages hourly SMTP rate throttles across diverse sender domains.</p>",
    status: "SCHEDULED",
    idempotencyKey: "sha256-c3d4e5f6a1b27890123456789abcdef0123456789abcdef0123456789abcdef2",
    bullmqJobId: "bull:email:1004",
    scheduledAt: new Date(Date.now() + 1000 * 60 * 45).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
    sender: {
      displayName: demoSenders[1].displayName,
      email: demoSenders[1].email,
    },
    campaign: {
      name: "CloudScale Infra Sync",
      scheduledAt: new Date(Date.now() + 1000 * 60 * 45).toISOString(),
    },
  },
  {
    id: "sch-005",
    campaignId: "camp-02",
    senderId: demoSenders[1].id,
    recipientEmail: "marcus.vance@fintechedge.co",
    recipientName: "Marcus Vance",
    subject: "Demo invitation: Outbox zero-cron job scheduler",
    body: "<p>Hi Marcus,</p><p>We automated Slack alerts when mailboxes hit quota boundaries, with a 1-hour Redis suppression guard.</p>",
    status: "SCHEDULED",
    idempotencyKey: "sha256-d4e5f6a1b2c37890123456789abcdef0123456789abcdef0123456789abcdef3",
    bullmqJobId: "bull:email:1005",
    scheduledAt: new Date(Date.now() + 1000 * 60 * 55).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
    sender: {
      displayName: demoSenders[1].displayName,
      email: demoSenders[1].email,
    },
    campaign: {
      name: "CloudScale Infra Sync",
      scheduledAt: new Date(Date.now() + 1000 * 60 * 45).toISOString(),
    },
  },

  // Sent emails
  {
    id: "snt-001",
    campaignId: "camp-prev",
    senderId: demoSenders[0].id,
    recipientEmail: "michael.chang@datastride.io",
    recipientName: "Michael Chang",
    subject: "Infrastructure walkthrough: Ethereal test mailbox provisioning",
    body: "<p>Hi Michael,</p><p>Your test credentials have been auto-generated with 20 emails/hour quota. Check your delivery link.</p>",
    status: "SENT",
    idempotencyKey: "sha256-4b227777d4dd1fc61c6f884f48641d02b4d121d3fd328cb08b5531fcacdabf8a",
    bullmqJobId: "bull:email:0991",
    sentAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    scheduledAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 35).toISOString(),
    sender: {
      displayName: demoSenders[0].displayName,
      email: demoSenders[0].email,
    },
    campaign: {
      name: "Beta Pilot Launch",
      scheduledAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    },
  },
  {
    id: "snt-002",
    campaignId: "camp-prev",
    senderId: demoSenders[0].id,
    recipientEmail: "lisa.turner@quantumshift.ai",
    recipientName: "Lisa Turner",
    subject: "Full-text Elasticsearch sync benchmark results",
    body: "<p>Hi Lisa,</p><p>Elasticsearch inverted index sync completed in 32ms post-DB commit with zero read contention.</p>",
    status: "SENT",
    idempotencyKey: "sha256-ef2d127de37b942baad06145e54b0c619a1f22327b2ebbcfbec78f5564afe39d",
    bullmqJobId: "bull:email:0992",
    sentAt: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
    scheduledAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 50).toISOString(),
    sender: {
      displayName: demoSenders[0].displayName,
      email: demoSenders[0].email,
    },
    campaign: {
      name: "Beta Pilot Launch",
      scheduledAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    },
  },
  {
    id: "snt-003",
    campaignId: "camp-prev",
    senderId: demoSenders[1].id,
    recipientEmail: "jason.reed@apexsystems.com",
    recipientName: "Jason Reed",
    subject: "Non-blocking sender rate limit demonstration",
    body: "<p>Hi Jason,</p><p>Notice that our worker automatically calculated the millisecond offset to the next hour slot without stalling the queue.</p>",
    status: "SENT",
    idempotencyKey: "sha256-9a008c2d5854be7e4f9b87063fe45b85efec05efec009695d86b76c8c4a04d9c",
    bullmqJobId: "bull:email:0993",
    sentAt: new Date(Date.now() - 1000 * 60 * 65).toISOString(),
    scheduledAt: new Date(Date.now() - 1000 * 60 * 70).toISOString(),
    createdAt: new Date(Date.now() - 1000 * 60 * 80).toISOString(),
    sender: {
      displayName: demoSenders[1].displayName,
      email: demoSenders[1].email,
    },
    campaign: {
      name: "Beta Pilot Launch",
      scheduledAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    },
  },
];

export const demoSlackConfig = {
  connected: true,
  config: {
    teamName: "Evaluation Sandbox Slack",
    channelName: "system-alerts",
    webhookUrl: "https://httpbin.org/status/200",
    enabled: true,
  },
};

export const demoQueueStats = {
  counts: {
    active: 1,
    delayed: 5,
    waiting: 2,
    completed: 24,
    failed: 0,
    paused: 0,
    total: 32,
  },
  isPaused: false,
  redis: {
    memory: "2.41 MB",
    connectedClients: 3,
    status: "ready (PONG)",
  },
  delayedJobs: [
    {
      id: "bull:email:1001",
      name: "send-email",
      delay: 900000,
      timestamp: Date.now(),
      attemptsMade: 0,
      recipientEmail: "alex.carter@techflow.io",
      senderId: demoSenders[0].id,
    },
    {
      id: "bull:email:1002",
      name: "send-email",
      delay: 1200000,
      timestamp: Date.now(),
      attemptsMade: 0,
      recipientEmail: "sarah.jenkins@acmehealth.com",
      senderId: demoSenders[0].id,
    },
    {
      id: "bull:email:1003",
      name: "send-email",
      delay: 1800000,
      timestamp: Date.now(),
      attemptsMade: 0,
      recipientEmail: "david.kim@vanguardlogic.org",
      senderId: demoSenders[0].id,
    },
  ],
  activeJobs: [
    {
      id: "bull:email:1000",
      name: "send-email",
      recipientEmail: "elena.rostova@cloudscale.net",
    },
  ],
};
