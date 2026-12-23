import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { attendanceStatusLabel, formatBreakMinutes } from "@/lib/attendance/calendar";
import { statusBadgeClass } from "@/lib/design-tokens";
import { formatDate, formatTime } from "@/lib/datetime";
import { cn } from "@/lib/utils";

export type AttendanceTableRow = {
  id: string;
  checkInAt: string;
  checkOutAt: string | null;
  breakMinutes?: number;
  totalHours: number;
  status: string;
};

export function AttendanceTable({ records }: { records: AttendanceTableRow[] }) {
  return (
    <Table className="min-w-[640px]">
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="px-4">Date</TableHead>
          <TableHead className="px-4">Check in</TableHead>
          <TableHead className="px-4">Check out</TableHead>
          <TableHead className="px-4">Break</TableHead>
          <TableHead className="px-4">Hours</TableHead>
          <TableHead className="px-4">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {records.map((record) => (
          <TableRow key={record.id} className="text-hop-ink">
            <TableCell className="px-4 py-2.5 tabular-nums">{formatDate(record.checkInAt)}</TableCell>
            <TableCell className="px-4 py-2.5 tabular-nums">{formatTime(record.checkInAt) || "—"}</TableCell>
            <TableCell className="px-4 py-2.5 tabular-nums">{formatTime(record.checkOutAt) || "—"}</TableCell>
            <TableCell className="px-4 py-2.5 tabular-nums">{formatBreakMinutes(record.breakMinutes)}</TableCell>
            <TableCell className="px-4 py-2.5 tabular-nums">{record.totalHours}h</TableCell>
            <TableCell className="px-4 py-2.5">
              <Badge variant="outline" className={cn("text-xs", statusBadgeClass(record.status))}>
                {attendanceStatusLabel(record.status)}
              </Badge>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
