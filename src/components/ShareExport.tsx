import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Link2,
  MessageSquareText,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { AppState, ScheduleRound } from '../types';
import { formatWechatNotice } from '../utils/wechatFormatter';
import { renderSchedulePosterDataUrl } from '../utils/posterGenerator';
import { encodeStateToShareUrl, exportScheduleToCsv } from '../utils/storage';

interface ShareExportProps {
  state: AppState;
  activeRound: ScheduleRound;
  serverAvailable: boolean;
  onImportState: (next: AppState) => void;
  onResetDefault: () => void;
  onToast: (msg: string) => void;
}

export const ShareExport: React.FC<ShareExportProps> = ({
  state,
  activeRound,
  serverAvailable,
  onImportState,
  onResetDefault,
  onToast,
}) => {
  const [includeWeekday, setIncludeWeekday] = useState(true);
  const [includeVersionBanner, setIncludeVersionBanner] = useState(true);
  const [includeDeferredNote, setIncludeDeferredNote] = useState(true);
  const [includeStationsGuide, setIncludeStationsGuide] = useState(false);
  const [includeShareLink, setIncludeShareLink] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [posterUrl, setPosterUrl] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const shareUrl = useMemo(() => {
    if (serverAvailable) {
      return `${window.location.origin}${window.location.pathname}`;
    }
    return encodeStateToShareUrl(state);
  }, [state, serverAvailable]);

  const noticeText = useMemo(
    () =>
      formatWechatNotice(state.settings, activeRound, state.stations, {
        includeWeekday,
        includeVersionBanner,
        includeDeferredNote,
        includeStationsGuide,
        shareUrl: includeShareLink ? shareUrl : undefined,
      }),
    [
      state.settings,
      activeRound,
      state.stations,
      includeWeekday,
      includeVersionBanner,
      includeDeferredNote,
      includeStationsGuide,
      includeShareLink,
      shareUrl,
    ]
  );

  useEffect(() => {
    try {
      const dataUrl = renderSchedulePosterDataUrl(state.settings, activeRound, state.stations);
      setPosterUrl(dataUrl);
    } catch {
      setPosterUrl('');
    }
  }, [state.settings, activeRound, state.stations]);

  const copyText = async (text: string, onDone: () => void, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    onDone();
    onToast(toastMsg);
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPoster = () => {
    if (!posterUrl) return;
    const a = document.createElement('a');
    a.href = posterUrl;
    a.download = `四18班晨间护校安排-v${activeRound.version}.png`;
    a.click();
    onToast('已下载高清排班长图，可直接发至微信家长群');
  };

  const handleDownloadCsv = () => {
    const csv = exportScheduleToCsv(state);
    downloadFile(csv, `四18班护校排班-v${activeRound.version}.csv`, 'text/csv;charset=utf-8;');
    onToast('已导出 Excel/WPS 表格 (.csv)');
  };

  const handleDownloadJson = () => {
    downloadFile(
      JSON.stringify(state, null, 2),
      `护校排班备份-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json'
    );
    onToast('已导出完整 JSON 数据备份');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (!parsed || !Array.isArray(parsed.rounds) || !Array.isArray(parsed.students)) {
          onToast('JSON 文件格式不正确');
          return;
        }
        onImportState(parsed);
        onToast('已成功恢复备份数据');
      } catch {
        onToast('解析 JSON 备份失败，请确认文件完整');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: WeChat Text Announcement Generator */}
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
                <MessageSquareText className="h-5 w-5 text-emerald-600" />
                微信家长群通知一键生成
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                完美还原群内习惯格式，带领队标识与版本号，再也不用担心手改漏号或重复。
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                copyText(
                  noticeText,
                  () => {
                    setCopiedNotice(true);
                    setTimeout(() => setCopiedNotice(false), 2000);
                  },
                  '已复制微信群通知，快去家长群粘贴发布吧！'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 shadow-xs transition cursor-pointer"
            >
              {copiedNotice ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copiedNotice ? '已复制' : '一键复制群公告'}
            </button>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-xl bg-stone-50 border border-stone-200/80 px-3.5 py-2.5 text-xs text-stone-700">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeWeekday}
                onChange={(e) => setIncludeWeekday(e.target.checked)}
                className="accent-orange-600"
              />
              日期旁显示星期几
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeVersionBanner}
                onChange={(e) => setIncludeVersionBanner(e.target.checked)}
                className="accent-orange-600"
              />
              附带「⬆️以这个为准」与版本时间
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeDeferredNote}
                onChange={(e) => setIncludeDeferredNote(e.target.checked)}
                className="accent-orange-600"
              />
              附带本轮轮空/延后学号
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeStationsGuide}
                onChange={(e) => setIncludeStationsGuide(e.target.checked)}
                className="accent-orange-600"
              />
              附带 6 个岗位说明
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeShareLink}
                onChange={(e) => setIncludeShareLink(e.target.checked)}
                className="accent-orange-600"
              />
              附带在线查排班链接
            </label>
          </div>

          <textarea
            readOnly
            rows={17}
            value={noticeText}
            className="w-full rounded-xl border border-stone-200 bg-[#faf8f4] p-3.5 text-xs leading-relaxed text-stone-800 focus:outline-none select-all"
          />

          {/* Zero-Server Share Link */}
          <div className="rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-orange-950 flex items-center gap-1.5">
                <Link2 className="h-4 w-4 text-orange-600" />
                {serverAvailable
                  ? '在线同步访问链接（已连接服务端）'
                  : '免服务器快照分享链接（静态部署也能直接发群里！）'}
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    shareUrl,
                    () => {
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 2000);
                    },
                    '已复制分享链接，发到家长群即可直接打开查学号'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg bg-orange-600 px-3 py-1 text-xs font-semibold text-white hover:bg-orange-700 cursor-pointer"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? '已复制链接' : '复制分享链接'}
              </button>
            </div>
            <p className="text-[11px] text-orange-900/80 leading-relaxed">
              {serverAvailable
                ? '当前运行在服务端同步模式，全班家长打开网站即可实时看到最新排班并提交调换申请。'
                : '当前为纯静态部署模式，系统将最新排班压缩编码进网址链接中；发给家长后无需任何数据库即可在微信里打开查询孩子学号。'}
            </p>
          </div>
        </div>

        {/* Right: High-DPI Poster Preview & Download */}
        <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs space-y-4 flex flex-col">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-orange-600" />
                排班高清长图（发群更醒目）
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                自动排版生成 2x 高清海报，长辈看图一目了然。
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadPoster}
              disabled={!posterUrl}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              保存长图
            </button>
          </div>

          <div className="flex-1 rounded-xl border border-stone-200 bg-stone-100 p-2 overflow-hidden flex items-start justify-center">
            {posterUrl ? (
              <img
                src={posterUrl}
                alt="护校排班长图预览"
                className="w-full max-w-[380px] rounded-lg shadow-sm border border-stone-200"
              />
            ) : (
              <div className="py-20 text-xs text-stone-400">正在生成海报预览...</div>
            )}
          </div>
        </div>
      </div>

      {/* Data Backup / Export / Reset */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-2xs">
        <h3 className="text-sm font-bold text-stone-900 mb-3">数据导出、备份与恢复</h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            导出 Excel / WPS 表格 (.csv)
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <Download className="h-4 w-4 text-sky-700" />
            导出完整数据备份 (.json)
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
          >
            <Upload className="h-4 w-4 text-orange-700" />
            从 JSON 备份恢复
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              if (window.confirm('确定要重置为四（18）班 12:04 默认初始排班数据吗？')) {
                onResetDefault();
              }
            }}
            className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            重置为初始示例数据
          </button>
        </div>
      </div>
    </div>
  );
};
