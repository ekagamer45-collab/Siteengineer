import 'dart:async';
import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';
import 'camera_screen.dart';
import 'config.dart';
import 'crop_screen.dart';
import 'history_controls.dart';
import 'main.dart' show tgl, showDownloadOptionsSheet;
import 'models.dart';
import 'rooms_screen.dart';
import 'send_report_ui.dart';
import 'store.dart';

class DayScreen extends StatelessWidget {
  const DayScreen({super.key, required this.index});
  final int index;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final sh = store.cfg.sheets[index];
        final dt = store.project.dateOf(index);
        return DefaultTabController(
          length: 2,
          child: Scaffold(
            appBar: AppBar(
              titleSpacing: 0,
              title: Text(
                '${hariNama[index]}, ${tgl(dt)}',
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.bold),
              ),
              actions: [
                HistoryActionButtons(store: store),
                IconButton(
                  tooltip: 'Kirim Laporan ${hariNama[index]} ke Admin',
                  icon: const Icon(Icons.cloud_upload_outlined),
                  onPressed: () => showSendReportToAdminDialog(
                    context,
                    store: store,
                    programType: store.activeCustomRevitId != null
                        ? 'custom'
                        : 'revitalisasi',
                    customProgramId: store.activeCustomRevitId,
                    initialDayIndex: index,
                  ),
                ),
                PopupMenuButton<String>(
                  tooltip: 'Menu Hari ${hariNama[index]}',
                  icon: const Icon(Icons.more_vert_rounded),
                  onSelected: (v) async {
                    if (v == 'download') {
                      showDownloadOptionsSheet(context, singleDayIndex: index);
                    } else if (v == 'rooms') {
                      await Navigator.push(
                        context,
                        MaterialPageRoute(builder: (_) => const RoomsScreen()),
                      );
                    } else if (v == 'copy' && index > 0) {
                      store.project.days[index]
                          .copyFrom(store.project.days[index - 1]);
                      store.changed(forceCheckpoint: true);
                    } else if (v == 'reset') {
                      final confirm = await showDialog<bool>(
                        context: context,
                        builder: (ctx) => AlertDialog(
                          title: const Text('Reset Foto Hari Ini?'),
                          content: Text(
                              'Semua foto dokumentasi pada ${sh.name} (${hariNama[index]}) akan dihapus bersih.'),
                          actions: [
                            TextButton(
                                onPressed: () => Navigator.pop(ctx, false),
                                child: const Text('Batal')),
                            FilledButton(
                              style: FilledButton.styleFrom(
                                  backgroundColor: Colors.red),
                              onPressed: () => Navigator.pop(ctx, true),
                              child: const Text('Reset Bersih'),
                            ),
                          ],
                        ),
                      );
                      if (confirm == true) {
                        await store.resetDayPhotos(index);
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(
                                content: Text(
                                    'Semua foto hari ini telah dibersihkan.')),
                          );
                        }
                      }
                    }
                  },
                  itemBuilder: (_) => [
                    PopupMenuItem(
                      value: 'download',
                      child: ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: const Icon(Icons.download_rounded),
                        title: Text('Unduh Excel / PDF (${hariNama[index]})'),
                      ),
                    ),
                    const PopupMenuItem(
                      value: 'rooms',
                      child: ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(Icons.meeting_room_outlined),
                        title: Text('Kelola Ruang & Tampak'),
                      ),
                    ),
                    if (index > 0)
                      PopupMenuItem(
                        value: 'copy',
                        child: ListTile(
                          contentPadding: EdgeInsets.zero,
                          leading: const Icon(Icons.copy_all),
                          title: Text('Salin dari ${hariNama[index - 1]}'),
                        ),
                      ),
                    const PopupMenuDivider(),
                    const PopupMenuItem(
                      value: 'reset',
                      child: ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(Icons.delete_sweep_outlined,
                            color: Colors.red),
                        title: Text('Reset Foto Hari Ini',
                            style: TextStyle(color: Colors.red)),
                      ),
                    ),
                  ],
                ),
              ],
              bottom:
                  const TabBar(tabs: [Tab(text: 'Data'), Tab(text: 'Foto')]),
            ),
            body: Column(
              children: [
                if (store.activeEditingSubmission != null)
                  Container(
                    width: double.infinity,
                    color: Colors.amber.shade50,
                    padding: const EdgeInsets.symmetric(
                        horizontal: 12, vertical: 8),
                    child: Row(
                      children: [
                        Icon(Icons.rate_review_rounded,
                            color: Colors.amber.shade900, size: 18),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Mode Periksa Admin (@${store.activeEditingSubmission!.username}) • Edit data/foto lalu Simpan Revisi',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w600,
                              color: Colors.amber.shade900,
                            ),
                          ),
                        ),
                        const SizedBox(width: 6),
                        FilledButton(
                          style: FilledButton.styleFrom(
                            backgroundColor: Colors.amber.shade800,
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 6),
                            minimumSize: Size.zero,
                            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          ),
                          onPressed: () => showSendReportToAdminDialog(
                            context,
                            store: store,
                            programType: store.activeCustomRevitId != null
                                ? 'custom'
                                : 'revitalisasi',
                            customProgramId: store.activeCustomRevitId,
                            initialDayIndex: index,
                          ),
                          child: const Text('Simpan Revisi',
                              style: TextStyle(
                                  fontSize: 11, fontWeight: FontWeight.bold)),
                        ),
                      ],
                    ),
                  ),
                Expanded(
                  child: TabBarView(children: [
                    DataTab(day: store.project.days[index], dayIndex: index),
                    PhotoTab(sheet: sh, dayIndex: index),
                  ]),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

// ======================= TAB DATA =======================
class DataTab extends StatefulWidget {
  const DataTab({super.key, required this.day, required this.dayIndex});
  final DayReport day;
  final int dayIndex;
  @override
  State<DataTab> createState() => _DataTabState();
}

class _DataTabState extends State<DataTab> with AutomaticKeepAliveClientMixin {
  Timer? _textSaveDebounce;
  bool _hasEditedText = false;

  @override
  bool get wantKeepAlive => true;
  DayReport get d => store.project.days[widget.dayIndex];
  DayReport? get _prevDay =>
      widget.dayIndex > 0 ? store.project.days[widget.dayIndex - 1] : null;

  Future<Activity?> _pickYesterdayActivity({int? preferredIndex}) async {
    final prev = _prevDay;
    if (prev == null) return null;
    final valid = prev.acts.where((a) => a.text.trim().isNotEmpty).toList();
    if (valid.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
            content: Text('Tidak ada kegiatan pada hari sebelumnya.')),
      );
      return null;
    }
    if (valid.length == 1) {
      return valid.first.copy();
    }
    return showDialog<Activity>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Pilih kegiatan dari ${hariNama[widget.dayIndex - 1]}'),
        content: SizedBox(
          width: double.maxFinite,
          child: ListView.separated(
            shrinkWrap: true,
            itemCount: valid.length,
            separatorBuilder: (_, __) => const Divider(height: 1),
            itemBuilder: (_, idx) {
              final act = valid[idx];
              final isPref = preferredIndex == idx;
              final subParts = <String>[
                if (act.volume.isNotEmpty || act.unit.isNotEmpty)
                  'Vol: ${act.volume} ${act.unit}'.trim(),
                if (act.note.isNotEmpty) 'Ket: ${act.note}',
              ];
              return ListTile(
                contentPadding: EdgeInsets.zero,
                leading: CircleAvatar(
                  radius: 14,
                  backgroundColor: isPref
                      ? Theme.of(context).colorScheme.primaryContainer
                      : null,
                  child:
                      Text('${idx + 1}', style: const TextStyle(fontSize: 12)),
                ),
                title: Text(act.text,
                    maxLines: 2, overflow: TextOverflow.ellipsis),
                subtitle: subParts.isEmpty ? null : Text(subParts.join(' · ')),
                onTap: () => Navigator.pop(ctx, act.copy()),
              );
            },
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
        ],
      ),
    );
  }

  void _upd([VoidCallback? f]) {
    _textSaveDebounce?.cancel();
    _textSaveDebounce = null;
    setState(() => f?.call());
    store.changed(forceCheckpoint: false);
  }

  void _scheduleTextSave() {
    _hasEditedText = true;
    store.scheduleSaveProject();
    _textSaveDebounce?.cancel();
    _textSaveDebounce = Timer(const Duration(milliseconds: 250), () {
      _textSaveDebounce = null;
      store.changed(forceCheckpoint: false);
    });
  }

  @override
  void dispose() {
    final hasPendingTextSave = _textSaveDebounce?.isActive ?? false;
    _textSaveDebounce?.cancel();
    _textSaveDebounce = null;
    if (hasPendingTextSave) {
      store.changed(forceCheckpoint: false);
    }
    if (_hasEditedText) {
      store.flushPendingSaves();
    }
    super.dispose();
  }

  Future<void> _pickWeatherTime(
    DayReport day,
    WeatherPeriod period, {
    required bool start,
  }) async {
    final value = start ? period.start : period.end;
    final parts = value.split(':');
    final initial = TimeOfDay(
      hour: parts.length == 2 ? (int.tryParse(parts[0]) ?? 7).clamp(0, 23) : 7,
      minute:
          parts.length == 2 ? (int.tryParse(parts[1]) ?? 0).clamp(0, 59) : 0,
    );
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null || !mounted) return;
    String two(int n) => n.toString().padLeft(2, '0');
    _upd(() {
      final time = '${two(picked.hour)}:${two(picked.minute)}';
      if (start) {
        period.start = time;
      } else {
        period.end = time;
      }
      _syncLegacyWeather(day);
    });
  }

  void _syncLegacyWeather(DayReport day) {
    day.weather = List<int>.filled(5, -1);
    for (var i = 0; i < day.weatherPeriods.length && i < 5; i++) {
      day.weather[i] = day.weatherPeriods[i].condition;
    }
    final conditions = day.weatherPeriods.map((e) => e.condition).toSet();
    day.weatherCondition = conditions.length == 1 ? conditions.single : -1;
    if (day.weatherPeriods.length == 1) {
      day.weatherStart = day.weatherPeriods.single.start;
      day.weatherEnd = day.weatherPeriods.single.end;
    }
  }

  Widget _buildWeatherCard(DayReport d) {
    const icons = [
      Icons.wb_sunny_rounded,
      Icons.grain_rounded,
      Icons.thunderstorm_rounded
    ];
    const colors = [Color(0xFFFFB300), Color(0xFF4FC3F7), Color(0xFF1E88E5)];
    return Card(
      elevation: 0,
      margin: const EdgeInsets.symmetric(vertical: 8),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: Colors.blue.shade100),
      ),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Kondisi Cuaca Lapangan',
              style: TextStyle(
                  fontWeight: FontWeight.bold,
                  fontSize: 14,
                  color: Color(0xFF0B3C7D)),
            ),
            const SizedBox(height: 8),
            for (var periodIndex = 0;
                periodIndex < d.weatherPeriods.length;
                periodIndex++) ...[
              Card(
                margin: const EdgeInsets.only(bottom: 8),
                color: Colors.blueGrey.shade50,
                child: Padding(
                  padding: const EdgeInsets.all(8),
                  child: Column(
                    children: [
                      Row(
                        children: [
                          Text('Rentang ${periodIndex + 1}',
                              style:
                                  const TextStyle(fontWeight: FontWeight.w600)),
                          const Spacer(),
                          IconButton(
                            tooltip: 'Hapus rentang cuaca',
                            visualDensity: VisualDensity.compact,
                            onPressed: () => _upd(() {
                              d.weatherPeriods.removeAt(periodIndex);
                              _syncLegacyWeather(d);
                            }),
                            icon: const Icon(Icons.delete_outline,
                                color: Colors.red),
                          ),
                        ],
                      ),
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => _pickWeatherTime(
                                d,
                                d.weatherPeriods[periodIndex],
                                start: true,
                              ),
                              icon: const Icon(Icons.schedule, size: 16),
                              label: Text(
                                  'Dari ${d.weatherPeriods[periodIndex].start}'),
                            ),
                          ),
                          const Padding(
                            padding: EdgeInsets.symmetric(horizontal: 6),
                            child: Text('sampai'),
                          ),
                          Expanded(
                            child: OutlinedButton.icon(
                              onPressed: () => _pickWeatherTime(
                                d,
                                d.weatherPeriods[periodIndex],
                                start: false,
                              ),
                              icon: const Icon(Icons.schedule, size: 16),
                              label: Text(
                                  '${d.weatherPeriods[periodIndex].end} WIB'),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 4),
                      Row(
                        children: [
                          for (var condition = 0;
                              condition < cuacaNama.length;
                              condition++)
                            Expanded(
                              child: Padding(
                                padding: EdgeInsets.only(
                                    right: condition == cuacaNama.length - 1
                                        ? 0
                                        : 6),
                                child: OutlinedButton.icon(
                                  style: OutlinedButton.styleFrom(
                                    foregroundColor: d
                                                .weatherPeriods[periodIndex]
                                                .condition ==
                                            condition
                                        ? Colors.white
                                        : Colors.black87,
                                    backgroundColor: d
                                                .weatherPeriods[periodIndex]
                                                .condition ==
                                            condition
                                        ? colors[condition]
                                        : null,
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 4, vertical: 9),
                                  ),
                                  onPressed: () => _upd(() {
                                    d.weatherPeriods[periodIndex].condition =
                                        condition;
                                    _syncLegacyWeather(d);
                                  }),
                                  icon: Icon(icons[condition], size: 15),
                                  label: Text(
                                    cuacaNama[condition],
                                    maxLines: 1,
                                    style: const TextStyle(fontSize: 10.5),
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ],
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                onPressed: d.weatherPeriods.length >= maxWeatherPeriods
                    ? null
                    : () => _upd(() {
                          final start = d.weatherPeriods.isEmpty
                              ? '07:00'
                              : d.weatherPeriods.last.end;
                          d.weatherPeriods.add(WeatherPeriod(
                            start: start,
                            end: '16:00',
                          ));
                          _syncLegacyWeather(d);
                        }),
                icon: const Icon(Icons.add),
                label: Text(
                    'Tambah Rentang Cuaca (${d.weatherPeriods.length}/$maxWeatherPeriods)'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _title(String t, {String? sub}) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Row(children: [
          Text(t,
              style: Theme.of(context)
                  .textTheme
                  .titleMedium
                  ?.copyWith(fontWeight: FontWeight.bold)),
          if (sub != null) ...[
            const SizedBox(width: 8),
            Text(sub, style: Theme.of(context).textTheme.bodySmall)
          ],
        ]),
      );

  Future<String?> _ask(String title) async {
    final c = TextEditingController();
    return showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: Text(title),
        content: TextField(
            controller: c,
            autofocus: true,
            textCapitalization: TextCapitalization.words),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context),
              child: const Text('Batal')),
          FilledButton(
              onPressed: () => Navigator.pop(context, c.text.trim()),
              child: const Text('Tambah')),
        ],
      ),
    );
  }

  Widget _chips(
      List<String> master, List<String> selected, int max, String addTitle) {
    return Wrap(
      spacing: 8,
      runSpacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        for (final name in master)
          InputChip(
            label: Text(
              name,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: selected.contains(name)
                    ? FontWeight.bold
                    : FontWeight.normal,
              ),
            ),
            selected: selected.contains(name),
            selectedColor: const Color(0xFF0B3C7D).withValues(alpha: 0.18),
            checkmarkColor: const Color(0xFF0B3C7D),
            deleteIcon: const Icon(Icons.cancel, size: 16),
            deleteIconColor: Colors.red.shade700,
            deleteButtonTooltipMessage: 'Hapus "$name"',
            onSelected: (on) {
              if (on && selected.length >= max) {
                ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text('Template hanya memuat $max baris.')));
                return;
              }
              _upd(() => on ? selected.add(name) : selected.remove(name));
            },
            onDeleted: () async {
              final confirm = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Hapus Item'),
                  content: Text(
                      'Hapus "$name" dari daftar pilihan? Anda dapat menambahkannya kembali kapan saja.'),
                  actions: [
                    TextButton(
                      onPressed: () => Navigator.pop(ctx, false),
                      child: const Text('Batal'),
                    ),
                    FilledButton(
                      style: FilledButton.styleFrom(
                          backgroundColor: Colors.red.shade700),
                      onPressed: () => Navigator.pop(ctx, true),
                      child: const Text('Hapus'),
                    ),
                  ],
                ),
              );
              if (confirm == true) {
                _upd(() {
                  master.remove(name);
                  selected.remove(name);
                });
                store.save();
              }
            },
          ),
        ActionChip(
          avatar: const Icon(Icons.add, size: 18),
          label: const Text('Tambah'),
          onPressed: () async {
            final n = await _ask(addTitle);
            if (n == null || n.isEmpty) return;
            _upd(() {
              if (!master.contains(n)) master.add(n);
              if (!selected.contains(n) && selected.length < max) selected.add(n);
            });
            store.save();
          },
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final p = store.project;
        return ListView(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 32),
            children: [
              // ---- tenaga kerja
              _title('Tenaga kerja', sub: 'maks. $maxWorkers'),
              for (final w in d.workers)
                Padding(
                  key: ObjectKey(w),
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Row(children: [
                    Expanded(
                      child: TextFormField(
                        initialValue: w.name,
                        decoration: const InputDecoration(
                            labelText: 'Jabatan',
                            border: OutlineInputBorder(),
                            isDense: true),
                        onChanged: (v) {
                          w.name = v;
                          _scheduleTextSave();
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      width: 80,
                      child: TextFormField(
                        initialValue: w.count == 0 ? '' : '${w.count}',
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                            labelText: 'Jumlah',
                            border: OutlineInputBorder(),
                            isDense: true),
                        onChanged: (v) {
                          w.count = int.tryParse(v) ?? 0;
                          _scheduleTextSave();
                        },
                      ),
                    ),
                    IconButton(
                        icon: const Icon(Icons.close),
                        onPressed: () => _upd(() => d.workers.remove(w))),
                  ]),
                ),
              if (d.workers.length < maxWorkers)
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                      onPressed: () => _upd(() => d.workers.add(Worker(''))),
                      icon: const Icon(Icons.add),
                      label: const Text('Tambah tenaga kerja')),
                ),

              // ---- alat & material
              _title('Alat digunakan', sub: 'maks. $maxTools'),
              _chips(p.toolsMaster, d.tools, maxTools, 'Nama alat baru'),
              _title('Material onsite', sub: 'maks. $maxMaterials'),
              _chips(p.materialsMaster, d.materials, maxMaterials,
                  'Nama material baru'),

              // ---- cuaca
              _buildWeatherCard(d),

              // ---- kegiatan
              _title('Kegiatan pelaksanaan hari ini', sub: 'maks. $maxActs'),
              for (var i = 0; i < d.acts.length; i++) _activity(i),
              if (d.acts.length < maxActs)
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    TextButton.icon(
                      onPressed: () => _upd(() => d.acts.add(Activity())),
                      icon: const Icon(Icons.add),
                      label: const Text('Tambah kegiatan'),
                    ),
                    if (widget.dayIndex > 0)
                      TextButton.icon(
                        onPressed: () async {
                          final copy = await _pickYesterdayActivity(
                            preferredIndex: d.acts.length,
                          );
                          if (copy == null) return;
                          _upd(() => d.acts.add(copy));
                        },
                        icon: const Icon(Icons.history),
                        label: const Text('Duplikat kegiatan dari kemarin'),
                      ),
                  ],
                ),
            ]);
      },
    );
  }

  Widget _activity(int i) {
    final a = d.acts[i];
    InputDecoration dec(String l) => InputDecoration(
        labelText: l, border: const OutlineInputBorder(), isDense: true);
    return Card(
      key: ObjectKey(a),
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(10),
        child: Column(children: [
          Row(children: [
            Expanded(
              child: TextFormField(
                initialValue: a.text,
                minLines: 1,
                maxLines: 3,
                decoration: dec('${i + 1}. Uraian pekerjaan'),
                onChanged: (v) {
                  a.text = v;
                  _scheduleTextSave();
                },
              ),
            ),
            if (widget.dayIndex > 0)
              IconButton(
                tooltip: 'Duplikat kegiatan dari kemarin untuk baris ini',
                icon: const Icon(Icons.history),
                onPressed: () async {
                  final copy = await _pickYesterdayActivity(preferredIndex: i);
                  if (copy == null) return;
                  _upd(() => d.acts[i] = copy);
                },
              ),
            IconButton(
                icon: const Icon(Icons.delete_outline),
                onPressed: () => _upd(() => d.acts.remove(a))),
          ]),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(
              child: TextFormField(
                initialValue: a.volume,
                keyboardType:
                    const TextInputType.numberWithOptions(decimal: true),
                decoration: dec('Volume'),
                onChanged: (v) {
                  a.volume = v;
                  _scheduleTextSave();
                },
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: TextFormField(
                initialValue: a.unit,
                decoration: dec('Satuan (m2, bh…)'),
                onChanged: (v) {
                  a.unit = v;
                  _scheduleTextSave();
                },
              ),
            ),
          ]),
          const SizedBox(height: 8),
          TextFormField(
            initialValue: a.note,
            minLines: 1,
            maxLines: 3,
            decoration: dec('${i + 1}. Kendala / solusi'),
            onChanged: (v) {
              a.note = v;
              _scheduleTextSave();
            },
          ),
        ]),
      ),
    );
  }
}

// ======================= TAB FOTO =======================
class PhotoTab extends StatelessWidget {
  const PhotoTab({super.key, required this.sheet, required this.dayIndex});
  final SheetCfg sheet;
  final int dayIndex;

  Future<void> _openCamera(BuildContext context, Slot s) async {
    try {
      final ok = await Navigator.push<bool>(
        context,
        MaterialPageRoute(builder: (_) => CameraScreen(slot: s)),
      );
      if (ok == true && context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            duration: Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
            content: Text('Foto ber-GPS berhasil disimpan.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Kamera GPS bermasalah: $e')),
        );
      }
    }
  }

  Future<void> _pickGallery(BuildContext context, Slot s) async {
    final msg = ScaffoldMessenger.of(context);
    try {
      final x = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 2400,
        imageQuality: 90,
      );
      if (x == null) return;
      final raw = await x.readAsBytes();
      final normalized = await normalizeImageBytes(raw);
      if (!context.mounted) return;
      final crop = await PhotoCropDialog.show(
        context,
        rawBytes: normalized,
        aspect: s.aspect,
        title: s.label,
      );
      if (crop == null) return;
      await store.setPhoto(s, normalized, crop: crop);
      try {
        await store.savePhotoToGallery(s);
      } catch (_) {}
      if (context.mounted) {
        msg.showSnackBar(
          const SnackBar(
            duration: Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
            content: Text('Foto galeri berhasil disimpan.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      msg.showSnackBar(SnackBar(content: Text('Foto gagal diproses: $e')));
    }
  }

  Future<void> _pickDocument(BuildContext context, Slot s) async {
    final msg = ScaffoldMessenger.of(context);
    try {
      final res = await FilePicker.platform.pickFiles(
        type: FileType.custom,
        allowedExtensions: [
          'jpg',
          'jpeg',
          'png',
          'webp',
          'bmp',
          'heic',
          'heif'
        ],
        withData: false,
      );
      if (res == null || res.files.isEmpty) return;
      final picked = res.files.first;
      Uint8List? raw;
      if (picked.path != null) {
        raw = await File(picked.path!).readAsBytes();
      }
      if (raw == null) throw StateError('File dokumen tidak terbaca');
      final normalized = await normalizeImageBytes(raw);
      if (!context.mounted) return;
      final crop = await PhotoCropDialog.show(
        context,
        rawBytes: normalized,
        aspect: s.aspect,
        title: s.label,
      );
      if (crop == null) return;
      await store.setPhoto(s, normalized, crop: crop);
      try {
        await store.savePhotoToGallery(s);
      } catch (_) {}
      if (context.mounted) {
        msg.showSnackBar(
          const SnackBar(
            duration: Duration(seconds: 2),
            behavior: SnackBarBehavior.floating,
            content: Text('Foto dokumen berhasil disimpan.'),
            backgroundColor: Colors.green,
          ),
        );
      }
    } catch (e) {
      msg.showSnackBar(SnackBar(content: Text('Dokumen gagal diproses: $e')));
    }
  }

  void _confirmDeletePhoto(BuildContext context, Slot s) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Row(
          children: [
            Icon(Icons.delete_outline, color: Colors.red),
            SizedBox(width: 8),
            Text('Hapus Foto?'),
          ],
        ),
        content: Text(
            'Hapus foto "${s.label}"? Anda bisa menggunakan tombol UNDO jika ingin mengembalikan foto ini.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Batal'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red),
            onPressed: () {
              Navigator.pop(ctx);
              store.removePhoto(s);
              if (context.mounted) {
                ScaffoldMessenger.of(context)
                  ..hideCurrentSnackBar()
                  ..showSnackBar(
                    SnackBar(
                      duration: const Duration(seconds: 2),
                      behavior: SnackBarBehavior.floating,
                      content: Text('Foto "${s.label}" berhasil dihapus.'),
                      action: SnackBarAction(
                        label: 'UNDO',
                        onPressed: () => store.undo(),
                      ),
                    ),
                  );
              }
            },
            child: const Text('Hapus'),
          ),
        ],
      ),
    );
  }

  void _viewPhotoDialog(BuildContext context, Slot s) {
    showDialog<void>(
      context: context,
      builder: (ctx) => Dialog.fullscreen(
        backgroundColor: Colors.black,
        child: Stack(
          fit: StackFit.expand,
          children: [
            InteractiveViewer(
              minScale: 0.5,
              maxScale: 4.0,
              child: Center(
                child: Image.file(
                  store.photoFile(s),
                  key: ValueKey('${s.id}_${store.photoVersion(s)}'),
                ),
              ),
            ),
            Positioned(
              top: 16,
              left: 16,
              right: 16,
              child: SafeArea(
                child: Row(
                  children: [
                    IconButton.filledTonal(
                      icon: const Icon(Icons.arrow_back),
                      onPressed: () => Navigator.pop(ctx),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        s.label,
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.bold,
                          fontSize: 14,
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    IconButton.filledTonal(
                      tooltip: 'Simpan ke Galeri HP',
                      icon: const Icon(Icons.download),
                      onPressed: () async {
                        final ok = await store.savePhotoToGallery(s);
                        if (ctx.mounted) {
                          ScaffoldMessenger.of(ctx).showSnackBar(
                            SnackBar(
                              duration: const Duration(seconds: 2),
                              content: Text(ok
                                  ? 'Foto tersimpan ke Galeri HP (Album: LaporanHarian)'
                                  : 'Gagal menyimpan ke galeri'),
                              backgroundColor: ok ? Colors.green : Colors.red,
                            ),
                          );
                        }
                      },
                    ),
                    IconButton.filledTonal(
                      tooltip: 'Bagikan',
                      icon: const Icon(Icons.share),
                      onPressed: () {
                        Share.shareXFiles([XFile(store.photoFile(s).path)],
                            text: s.label);
                      },
                    ),
                    IconButton.filled(
                      style: IconButton.styleFrom(
                        backgroundColor: Colors.red.shade700,
                        foregroundColor: Colors.white,
                      ),
                      tooltip: 'Hapus Foto Ini',
                      icon: const Icon(Icons.delete_outline),
                      onPressed: () {
                        Navigator.pop(ctx);
                        _confirmDeletePhoto(context, s);
                      },
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _menu(BuildContext context, Slot s) {
    final allowGallery = store.project.allowGallery;
    showModalBottomSheet(
      context: context,
      builder: (_) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(
              title: Text(s.label,
                  style: const TextStyle(fontWeight: FontWeight.bold))),
          ListTile(
            leading: const Icon(Icons.photo_camera, color: Color(0xFF0B3C7D)),
            title: const Text('Foto dengan GPS (Kamera GPS)'),
            onTap: () {
              Navigator.pop(context);
              _openCamera(context, s);
            },
          ),
          if (allowGallery) ...[
            ListTile(
              leading: const Icon(Icons.photo_library, color: Colors.indigo),
              title: const Text('Ambil dari galeri'),
              onTap: () {
                Navigator.pop(context);
                _pickGallery(context, s);
              },
            ),
            ListTile(
              leading: const Icon(Icons.folder_open, color: Colors.orange),
              title: const Text('Ambil dari folder'),
              onTap: () {
                Navigator.pop(context);
                _pickDocument(context, s);
              },
            ),
          ],
          if (store.hasPhoto(s)) ...[
            const Divider(),
            ListTile(
              leading: const Icon(Icons.fullscreen, color: Colors.blueAccent),
              title: const Text('Lihat Foto Layar Penuh'),
              onTap: () {
                Navigator.pop(context);
                _viewPhotoDialog(context, s);
              },
            ),
            ListTile(
              leading: const Icon(Icons.delete_outline, color: Colors.red),
              title: const Text('Hapus foto ini',
                  style: TextStyle(
                      color: Colors.red, fontWeight: FontWeight.bold)),
              onTap: () {
                Navigator.pop(context);
                _confirmDeletePhoto(context, s);
              },
            ),
          ],
        ]),
      ),
    );
  }

  void _showAddRoomDialog(BuildContext context) {
    final ctrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Tambah Ruang Baru'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: 'Nama Ruang',
            hintText: 'Misal: RUANG KELAS 5, TOILET, GUDANG...',
            border: OutlineInputBorder(),
          ),
          textCapitalization: TextCapitalization.characters,
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final val = ctrl.text.trim();
              if (val.isNotEmpty) {
                store.addRoom(val);
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(content: Text('Ruang "$val" berhasil ditambahkan.')),
                );
              }
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  void _showAddTampakDialog(BuildContext context, RoomConfig room) {
    final ctrl = TextEditingController();
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Tambah Tampak di ${room.name}'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: 'Nama Tampak',
            hintText: 'Misal: TAMPAK KIRI, TAMPAK ATAP, TAMPAK LANTAI...',
            border: OutlineInputBorder(),
          ),
          textCapitalization: TextCapitalization.characters,
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final val = ctrl.text.trim();
              if (val.isNotEmpty) {
                store.addViewToRoom(room.id, val);
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                      content: Text(
                          'Tampak "$val" berhasil ditambahkan di ${room.name}.')),
                );
              }
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  void _showRenameRoomDialog(BuildContext context, RoomConfig room) {
    final ctrl = TextEditingController(text: room.name);
    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Ubah Nama Ruang'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          decoration: const InputDecoration(
            labelText: 'Nama Ruang',
            border: OutlineInputBorder(),
          ),
          textCapitalization: TextCapitalization.characters,
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Batal')),
          FilledButton(
            onPressed: () {
              final val = ctrl.text.trim();
              if (val.isNotEmpty) {
                store.renameRoom(room.id, val);
                Navigator.pop(ctx);
                ScaffoldMessenger.of(context).showSnackBar(
                  SnackBar(
                      content: Text('Nama ruang diperbarui menjadi "$val".')),
                );
              }
            },
            child: const Text('Simpan'),
          ),
        ],
      ),
    );
  }

  Widget _buildSlotCard(BuildContext context, Slot s) {
    final has = store.hasPhoto(s);
    final meta = store.photoMetaOf(s);
    final hasGps = meta?.hasGps ?? false;

    return InkWell(
      onTap: () => _menu(context, s),
      child: Card(
        clipBehavior: Clip.antiAlias,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(10),
          side: BorderSide(
              color: has ? Colors.transparent : Colors.grey.shade300),
        ),
        color: has ? null : Colors.grey.shade50,
        child: Stack(
          fit: StackFit.expand,
          children: [
            if (has)
              Image.file(
                store.photoFile(s),
                key: ValueKey('${s.id}_${store.photoVersion(s)}'),
                fit: BoxFit.cover,
                cacheWidth: 600,
                errorBuilder: (_, __, ___) => Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(Icons.broken_image_outlined,
                        size: 30, color: Colors.grey.shade500),
                    const SizedBox(height: 4),
                    Text('Memuat ulang...',
                        style: TextStyle(
                            fontSize: 10, color: Colors.grey.shade600)),
                  ],
                ),
              )
            else
              Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(Icons.add_a_photo_outlined,
                      size: 32, color: Colors.blue.shade700),
                  const SizedBox(height: 4),
                  const Text('Ambil Foto',
                      style: TextStyle(fontSize: 10.5, color: Colors.black54)),
                ],
              ),
            if (has) ...[
              Positioned(
                top: 6,
                left: 6,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
                  decoration: BoxDecoration(
                    color: hasGps
                        ? Colors.green.shade800.withValues(alpha: 0.88)
                        : Colors.orange.shade900.withValues(alpha: 0.88),
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        hasGps ? Icons.location_on : Icons.location_off,
                        size: 13,
                        color: Colors.white,
                      ),
                      const SizedBox(width: 3),
                      Text(
                        hasGps ? 'GPS' : 'Tanpa GPS',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 10,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              Positioned(
                top: 4,
                right: 4,
                child: InkWell(
                  onTap: () => _confirmDeletePhoto(context, s),
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                      color: Colors.black54,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.close_rounded,
                        size: 14, color: Colors.white),
                  ),
                ),
              ),
            ],
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: Container(
                color: Colors.black54,
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                child: Text(
                  s.label,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 11),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildRoomSection(
      BuildContext context, RoomConfig room, List<Slot> slots) {
    final filledCount = slots.where(store.hasPhoto).length;
    final totalCount = slots.length;
    final isComplete = filledCount == totalCount && totalCount > 0;

    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: isComplete ? Colors.green.shade300 : Colors.grey.shade300,
          width: isComplete ? 1.5 : 1.0,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Baris Header Ruang
            Row(
              children: [
                Container(
                  padding: const EdgeInsets.all(6),
                  decoration: BoxDecoration(
                    color: isComplete
                        ? Colors.green.shade50
                        : const Color(0xFFEBF3FC),
                    shape: BoxShape.circle,
                  ),
                  child: Icon(
                    Icons.meeting_room_rounded,
                    size: 18,
                    color: isComplete
                        ? Colors.green.shade800
                        : const Color(0xFF0B3C7D),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        room.name,
                        style: const TextStyle(
                            fontWeight: FontWeight.bold, fontSize: 14),
                      ),
                      Text(
                        '$filledCount / $totalCount foto terisi',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: isComplete
                              ? Colors.green.shade800
                              : (filledCount > 0
                                  ? Colors.blue.shade800
                                  : Colors.grey.shade600),
                        ),
                      ),
                    ],
                  ),
                ),
                if (room.id != 'extra') ...[
                  IconButton(
                    tooltip: 'Tambah Tampak di ${room.name}',
                    icon: const Icon(Icons.add_photo_alternate_outlined,
                        size: 20),
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _showAddTampakDialog(context, room),
                  ),
                  IconButton(
                    tooltip: 'Ubah Nama Ruang',
                    icon: const Icon(Icons.edit_outlined, size: 20),
                    visualDensity: VisualDensity.compact,
                    onPressed: () => _showRenameRoomDialog(context, room),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 10),

            // Grid Foto dalam Ruang Ini
            GridView.builder(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: 2,
                mainAxisSpacing: 10,
                crossAxisSpacing: 10,
                childAspectRatio: 1.15,
              ),
              itemCount: slots.length,
              itemBuilder: (context, i) => _buildSlotCard(context, slots[i]),
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _repairActivePhotos(BuildContext context) async {
    final sub = store.activeEditingSubmission;
    if (sub == null) return;
    String statusMsg = 'Membersihkan cache & mengunduh ulang foto asli...';
    StateSetter? dlgSet;
    bool dlgOpen = true;
    showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => StatefulBuilder(
        builder: (_, setDlg) {
          dlgSet = setDlg;
          return AlertDialog(
            shape:
                RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            content: Row(
              children: [
                const CircularProgressIndicator(),
                const SizedBox(width: 16),
                Expanded(
                  child: Text(statusMsg, style: const TextStyle(fontSize: 13)),
                ),
              ],
            ),
          );
        },
      ),
    ).then((_) => dlgOpen = false);

    final res = await store.repairSubmissionPhotos(
      sub,
      onProgress: (m) {
        statusMsg = m;
        if (dlgOpen && dlgSet != null) {
          try {
            dlgSet!(() {});
          } catch (_) {}
        }
      },
    );

    if (context.mounted &&
        dlgOpen &&
        Navigator.of(context, rootNavigator: true).canPop()) {
      Navigator.of(context, rootNavigator: true).pop();
    }
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(res.message),
          backgroundColor:
              res.ok ? Colors.green.shade700 : Colors.red.shade700,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: store,
      builder: (context, _) {
        final currentSlots = store.activeSlotsForSheet(dayIndex);
        final list = currentSlots.isNotEmpty ? currentSlots : sheet.slots;
        if (list.isEmpty) {
          return const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'Template hari ini tidak punya halaman dokumentasi foto.',
                textAlign: TextAlign.center,
              ),
            ),
          );
        }

        // Penggolongan foto berdasarkan ruang
        final roomGroups = <({RoomConfig room, List<Slot> slots})>[];
        int slotOffset = 0;
        for (final r in store.rooms) {
          final count = r.views.length;
          final roomSlots = <Slot>[];
          for (var i = 0; i < count && (slotOffset + i) < list.length; i++) {
            roomSlots.add(list[slotOffset + i]);
          }
          slotOffset += count;
          roomGroups.add((room: r, slots: roomSlots));
        }
        if (slotOffset < list.length) {
          final extraSlots = list.sublist(slotOffset);
          roomGroups.add((
            room: RoomConfig(
              id: 'extra',
              name: 'Foto Tambahan',
              views: extraSlots.map((e) => e.label).toList(),
            ),
            slots: extraSlots,
          ));
        }

        final totalFilled = list.where(store.hasPhoto).length;

        return ListView(
          padding: const EdgeInsets.fromLTRB(12, 12, 12, 40),
          children: [
            // Header ringkasan & aksi kelola ruang
            Container(
              padding: const EdgeInsets.all(12),
              decoration: BoxDecoration(
                color: const Color(0xFFF0F4F8),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: Colors.blue.shade200),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const CircleAvatar(
                        radius: 18,
                        backgroundColor: Color(0xFF0B3C7D),
                        child: Icon(Icons.photo_library_rounded,
                            size: 20, color: Colors.white),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Total Dokumentasi: $totalFilled / ${list.length} Foto',
                              style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 13.5,
                                  color: Color(0xFF0B3C7D)),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              'Tergolong dalam ${roomGroups.length} ruang kerja',
                              style: TextStyle(
                                  fontSize: 12, color: Colors.grey.shade700),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton.icon(
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFF0B3C7D),
                            foregroundColor: Colors.white,
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 8),
                          ),
                          icon: const Icon(Icons.send_rounded, size: 15),
                          label: Text(
                            'Kirim ${hariNama[dayIndex]}',
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 12),
                          ),
                          onPressed: () => showSendReportToAdminDialog(
                            context,
                            store: store,
                            programType: store.activeCustomRevitId != null
                                ? 'custom'
                                : 'revitalisasi',
                            customProgramId: store.activeCustomRevitId,
                            initialDayIndex: dayIndex,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: FilledButton.tonalIcon(
                          style: FilledButton.styleFrom(
                            padding: const EdgeInsets.symmetric(
                                horizontal: 10, vertical: 8),
                          ),
                          icon: const Icon(Icons.tune_rounded, size: 16),
                          label: const Text(
                            'Kelola Ruang',
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(fontSize: 12),
                          ),
                          onPressed: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                                builder: (_) => const RoomsScreen()),
                          ),
                        ),
                      ),
                    ],
                  ),
                  if (store.activeEditingSubmission != null) ...[
                    const SizedBox(height: 8),
                    SizedBox(
                      width: double.infinity,
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: Colors.orange.shade900,
                          side: BorderSide(color: Colors.orange.shade400),
                          backgroundColor: Colors.orange.shade50,
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 8),
                        ),
                        icon: const Icon(Icons.build_circle_outlined, size: 17),
                        label: const Text(
                          'Perbaiki & Muat Ulang Foto Asli',
                          style: TextStyle(
                              fontSize: 12, fontWeight: FontWeight.bold),
                        ),
                        onPressed: () => _repairActivePhotos(context),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Daftar Ruang Penggolongan
            for (final group in roomGroups) ...[
              _buildRoomSection(context, group.room, group.slots),
              const SizedBox(height: 14),
            ],

            // Tombol Tambah Ruang di bawah
            Center(
              child: OutlinedButton.icon(
                style: OutlinedButton.styleFrom(
                  foregroundColor: const Color(0xFF0B3C7D),
                  side: BorderSide(color: Colors.blue.shade300),
                  shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(20)),
                  padding:
                      const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
                ),
                icon: const Icon(Icons.add_home_work_rounded, size: 18),
                label: const Text('Tambah Ruang Baru',
                    style: TextStyle(fontWeight: FontWeight.bold)),
                onPressed: () => _showAddRoomDialog(context),
              ),
            ),
          ],
        );
      },
    );
  }
}
