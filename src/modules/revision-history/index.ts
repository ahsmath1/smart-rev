import type { ISODate, RevisionLog, RevisionRating } from '../../shared/types/domain';
import { getDatabase, type SmartRevisionDB } from '../database';

export interface HistoryFilter {
  subjectId?: string;
  rating?: RevisionRating | 'all';
  fromDate?: ISODate;
  toDate?: ISODate;
}

export async function listRevisionLogsByChild(
  childId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<RevisionLog[]> {
  const logs = await db.revisionLogs.where('childId').equals(childId).toArray();
  return logs.sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
}

export function filterRevisionLogs(
  logs: readonly RevisionLog[],
  filter: HistoryFilter,
): RevisionLog[] {
  return logs.filter((log) => {
    if (filter.subjectId && filter.subjectId !== 'all' && log.subjectId !== filter.subjectId) {
      return false;
    }
    if (filter.rating && filter.rating !== 'all' && log.rating !== filter.rating) {
      return false;
    }
    if (filter.fromDate && log.reviewedDate < filter.fromDate) {
      return false;
    }
    if (filter.toDate && log.reviewedDate > filter.toDate) {
      return false;
    }
    return true;
  });
}
