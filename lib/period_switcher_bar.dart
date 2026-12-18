import 'package:flutter/material.dart';

/// Item ringkas arsip tanggal / minggu yang memiliki data lokal.
class SavedPeriodOption {
  const SavedPeriodOption({
    required this.date,
    required this.label,
    required this.photoCount,
    required this.isCurrent,
  });

  final DateTime date;
  final String label;
  final int photoCount;
  final bool isCurrent;
}

const _shortMonths = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

String formatShortDateId(DateTime d) =>
    '${d.day} ${_shortMonths[d.month - 1]} ${d.year}';

String formatWeekRangeId(DateTime monday) {
  final sunday = monday.add(const Duration(days: 6));
  if (monday.month == sunday.month && monday.year == sunday.year) {
    return '${monday.day}–${sunday.day} ${_shortMonths[sunday.month - 1]} ${sunday.year}';
  }
  return '${monday.day} ${_shortMonths[monday.month - 1]} – ${sunday.day} ${_shortMonths[sunday.month - 1]} ${sunday.year}';
}

/// Widget pemilih tanggal / minggu terpadu agar pindah tanggal & tarik arsip
/// minggu/tanggal sebelumnya selalu mudah tanpa kehilangan draf aktif.
class PeriodSwitcherBar extends StatelessWidget {
  const PeriodSwitcherBar({
    super.key,
    required this.title,
    required this.activeLabel,
    required this.accentColor,
    required this.onPrev,
    required this.onNext,
    required this.onPickDate,
    this.savedPeriods = const [],
    this.onSelectSaved,
    this.margin = const EdgeInsets.only(top: 10),
  });

  final String title;
  final String activeLabel;
  final Color accentColor;
  final VoidCallback onPrev;
  final VoidCallback onNext;
  final VoidCallback onPickDate;
  final List<SavedPeriodOption> savedPeriods;
  final ValueChanged<DateTime>? onSelectSaved;
  final EdgeInsetsGeometry margin;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: margin,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: accentColor.withValues(alpha: 0.22)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(
                  color: accentColor.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(Icons.calendar_month_rounded,
                    size: 18, color: accentColor),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: TextStyle(
                        fontSize: 10.5,
                        fontWeight: FontWeight.w600,
                        color: Colors.grey.shade600,
                      ),
                    ),
                    Text(
                      activeLabel,
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.bold,
                        color: Colors.black87,
                      ),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Periode sebelumnya',
                visualDensity: VisualDensity.compact,
                onPressed: onPrev,
                icon: Icon(Icons.chevron_left_rounded, color: accentColor),
              ),
              FilledButton.tonalIcon(
                style: FilledButton.styleFrom(
                  backgroundColor: accentColor.withValues(alpha: 0.12),
                  foregroundColor: accentColor,
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                  visualDensity: VisualDensity.compact,
                ),
                onPressed: onPickDate,
                icon: const Icon(Icons.edit_calendar_rounded, size: 15),
                label: const Text(
                  'Ganti Tgl',
                  style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.bold),
                ),
              ),
              IconButton(
                tooltip: 'Periode berikutnya',
                visualDensity: VisualDensity.compact,
                onPressed: onNext,
                icon: Icon(Icons.chevron_right_rounded, color: accentColor),
              ),
            ],
          ),
          if (savedPeriods.isNotEmpty) ...[
            const SizedBox(height: 8),
            SizedBox(
              height: 30,
              child: ListView.separated(
                scrollDirection: Axis.horizontal,
                itemCount: savedPeriods.length,
                separatorBuilder: (_, __) => const SizedBox(width: 6),
                itemBuilder: (_, idx) {
                  final item = savedPeriods[idx];
                  final caption = item.photoCount > 0
                      ? '${item.label} (${item.photoCount} foto)'
                      : item.label;
                  return ChoiceChip(
                    materialTapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    visualDensity: VisualDensity.compact,
                    labelPadding: const EdgeInsets.symmetric(horizontal: 6),
                    label: Text(
                      caption,
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight:
                            item.isCurrent ? FontWeight.bold : FontWeight.w500,
                        color: item.isCurrent ? Colors.white : accentColor,
                      ),
                    ),
                    selected: item.isCurrent,
                    selectedColor: accentColor,
                    backgroundColor: accentColor.withValues(alpha: 0.06),
                    side: BorderSide(
                      color: item.isCurrent
                          ? accentColor
                          : accentColor.withValues(alpha: 0.25),
                    ),
                    onSelected: onSelectSaved == null
                        ? null
                        : (_) {
                            if (!item.isCurrent) {
                              onSelectSaved!(item.date);
                            }
                          },
                  );
                },
              ),
            ),
          ],
        ],
      ),
    );
  }
}
