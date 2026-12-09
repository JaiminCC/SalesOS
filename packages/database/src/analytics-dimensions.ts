import type { Prisma } from '@prisma/client';
import { ANALYTICS_BREAKDOWN_LIMIT } from '@salesos/shared';

type Client = Prisma.TransactionClient;
const STALE_MS = 90 * 24 * 60 * 60 * 1000;

export type LeadDimensions = {
  groups: Array<{ dimension: string; key: string; count: number }>;
  truncated: boolean;
  scanned: number;
  total: number;
  missingIndustry: number;
  missingGeography: number;
  missingCompanySize: number;
  missingContactVerification: number;
  missingIcp: number;
  staleQualification: number;
};

export async function readLeadDimensions(tx: Client, activeWhere: Prisma.CrmLeadWhereInput, limit = ANALYTICS_BREAKDOWN_LIMIT): Promise<LeadDimensions> {
  const bounded = Math.min(Math.max(limit, 1), ANALYTICS_BREAKDOWN_LIMIT);
  const leads = await tx.crmLead.findMany({
    where: activeWhere,
    orderBy: { createdAt: 'asc' },
    take: bounded,
    select: {
      grade: true,
      icpName: true,
      productId: true,
      ownerUserId: true,
      contactId: true,
      lastResearchedAt: true,
      account: { select: { industry: true, country: true, sizeRange: true } },
      contact: { select: { verificationStatus: true } },
    },
  });
  const total = await tx.crmLead.count({ where: activeWhere });
  const staleBefore = new Date(Date.now() - STALE_MS);
  const groups = new Map<string, number>();
  let missingIndustry = 0;
  let missingGeography = 0;
  let missingCompanySize = 0;
  let missingContactVerification = 0;
  let missingIcp = 0;
  let staleQualification = 0;
  for (const lead of leads) {
    add(groups, 'industry', lead.account.industry);
    add(groups, 'geography', lead.account.country);
    add(groups, 'company_size', lead.account.sizeRange);
    add(groups, 'grade', lead.grade);
    add(groups, 'product', lead.productId);
    add(groups, 'icp', lead.icpName);
    add(groups, 'owner', lead.ownerUserId ? 'ASSIGNED' : 'UNASSIGNED');
    if (!lead.account.industry) missingIndustry += 1;
    if (!lead.account.country) missingGeography += 1;
    if (!lead.account.sizeRange) missingCompanySize += 1;
    if (!lead.contactId || !lead.contact || lead.contact.verificationStatus === 'UNKNOWN') missingContactVerification += 1;
    if (!lead.icpName) missingIcp += 1;
    if (lead.lastResearchedAt && lead.lastResearchedAt < staleBefore) staleQualification += 1;
  }
  return {
    groups: [...groups.entries()].map(([token, count]) => {
      const separator = token.indexOf(':');
      return { dimension: token.slice(0, separator), key: token.slice(separator + 1), count };
    }),
    truncated: total > leads.length,
    scanned: leads.length,
    total,
    missingIndustry,
    missingGeography,
    missingCompanySize,
    missingContactVerification,
    missingIcp,
    staleQualification,
  };
}

function add(groups: Map<string, number>, dimension: string, value: string | null | undefined): void {
  const key = value && value.trim() ? value.trim() : 'MISSING';
  const token = `${dimension}:${key}`;
  groups.set(token, (groups.get(token) ?? 0) + 1);
}
