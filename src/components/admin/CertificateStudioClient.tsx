"use client";

import { useState, useRef } from "react";
import {
  Award,
  ExternalLink,
  Printer,
  Download,
  RefreshCw,
  Sparkles,
  User,
  GraduationCap,
  Calendar,
  Hash,
  Globe,
  MapPin,
  Check,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";

interface StudentOption {
  id: string;
  name: string;
  email: string;
  batchName?: string | null;
  batchCode?: string | null;
}

interface RecentCert {
  id: string;
  studentName: string;
  title: string;
  certificateNumber: string;
  issueDate: string;
  category: string;
}

interface Props {
  students: StudentOption[];
  recentCertificates: RecentCert[];
  initialStudentName?: string;
}

const LEVELS = [
  "Beginner",
  "Core 1",
  "Core 2",
  "Core 3",
  "Core 4",
  "Intermediate 1",
  "Intermediate 2",
  "Intermediate 3",
  "Advance 1",
  "Advance 2",
  "Elite",
  "Master",
];

export function CertificateStudioClient({
  students,
  recentCertificates,
  initialStudentName = "Aarav Sharma",
}: Props) {
  const [studentName, setStudentName] = useState(initialStudentName);
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [level, setLevel] = useState("Beginner");
  const [serialNo, setSerialNo] = useState("SMC/2026/045");
  const [compDate, setCompDate] = useState(() => {
    const today = new Date();
    return today.toISOString().split("T")[0];
  });
  const [mode, setMode] = useState<"Online" | "Offline">("Online");
  const [copiedLink, setCopiedLink] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);

  const generateRandomSerial = () => {
    const randomNum = String(Math.floor(100 + Math.random() * 900));
    const year = new Date().getFullYear();
    setSerialNo(`SMC/${year}/${randomNum}`);
  };

  const handleStudentSelect = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const sId = e.target.value;
    setSelectedStudentId(sId);
    if (!sId) return;
    const found = students.find((s) => s.id === sId);
    if (found) {
      setStudentName(found.name);
    }
  };

  const generatorUrl = `/certificate-generator.html?name=${encodeURIComponent(
    studentName
  )}&level=${encodeURIComponent(level)}&serial=${encodeURIComponent(
    serialNo
  )}&date=${encodeURIComponent(compDate)}&mode=${encodeURIComponent(
    mode.toLowerCase()
  )}`;

  const handleCopyLink = () => {
    const fullUrl = `${window.location.origin}${generatorUrl}`;
    navigator.clipboard.writeText(fullUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handlePrint = () => {
    if (iframeRef.current && iframeRef.current.contentWindow) {
      iframeRef.current.contentWindow.print();
    } else {
      window.open(generatorUrl, "_blank");
    }
  };

  const loadCertificate = (cert: RecentCert) => {
    setStudentName(cert.studentName);
    setSerialNo(cert.certificateNumber);
    setCompDate(cert.issueDate);
    const foundLevel = LEVELS.find((l) => cert.title.toLowerCase().includes(l.toLowerCase()));
    if (foundLevel) setLevel(foundLevel);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#54121a] via-[#6e1a24] to-[#3a0d12] text-white shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-300 font-bold text-xs tracking-wider uppercase border border-amber-400/30">
              Official Academic Credential Studio
            </span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2.5">
            <Award className="w-6 h-6 text-amber-400" /> Strategic Mind Chess · Certificate Studio
          </h1>
          <p className="text-xs text-amber-100/80 max-w-2xl leading-relaxed">
            Generate, customize, and export verified Course Completion Certificates adhering to
            SMC institutional branding and government incubation credentials.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleCopyLink}
            className="bg-white/10 hover:bg-white/20 border-white/20 text-white text-xs gap-1.5"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied Direct URL
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Shareable URL
              </>
            )}
          </Button>

          <a
            href={generatorUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({
              variant: "primary",
              size: "sm",
              className: "bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 shadow-md",
            })}
          >
            <ExternalLink className="w-3.5 h-3.5" /> Fullscreen Studio
          </a>
        </div>
      </div>

      {/* Main Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Form Controls */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="border border-slate-200 dark:border-slate-800 shadow-sm">
            <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-amber-600" /> Certificate Parameters
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              {/* Select Enrolled Student */}
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-slate-500" /> Select Enrolled Student (Optional)
                </Label>
                <select
                  value={selectedStudentId}
                  onChange={handleStudentSelect}
                  className="w-full text-xs mt-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  <option value="">-- Choose student or type manually below --</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} {s.batchName ? `· [${s.batchName}]` : ""}
                    </option>
                  ))}
                </select>
              </div>

              {/* Student Name */}
              <div>
                <Label htmlFor="sName" className="text-xs font-semibold">
                  Student Full Name *
                </Label>
                <Input
                  id="sName"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="text-xs mt-1.5"
                />
              </div>

              {/* Course Level */}
              <div>
                <Label htmlFor="cLevel" className="text-xs font-semibold">
                  Course Level *
                </Label>
                <select
                  id="cLevel"
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="w-full text-xs mt-1.5 p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                >
                  {LEVELS.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl} Level
                    </option>
                  ))}
                </select>
              </div>

              {/* Serial Number & Generator */}
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor="sSerial" className="text-xs font-semibold flex items-center gap-1">
                    <Hash className="w-3.5 h-3.5 text-slate-500" /> Serial Number (S.No.)
                  </Label>
                  <button
                    type="button"
                    onClick={generateRandomSerial}
                    className="text-[11px] text-amber-600 dark:text-amber-400 hover:underline flex items-center gap-1 font-medium"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto-generate
                  </button>
                </div>
                <Input
                  id="sSerial"
                  value={serialNo}
                  onChange={(e) => setSerialNo(e.target.value)}
                  placeholder="SMC/2026/045"
                  className="text-xs mt-1.5 font-mono"
                />
              </div>

              {/* Completion Date */}
              <div>
                <Label htmlFor="cDate" className="text-xs font-semibold flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" /> Completion Date
                </Label>
                <Input
                  id="cDate"
                  type="date"
                  value={compDate}
                  onChange={(e) => setCompDate(e.target.value)}
                  className="text-xs mt-1.5"
                />
              </div>

              {/* Mode of Learning */}
              <div>
                <Label className="text-xs font-semibold">Mode of Learning</Label>
                <div className="grid grid-cols-2 gap-2 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setMode("Online")}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      mode === "Online"
                        ? "bg-[#6e1a24] text-white border-[#6e1a24] shadow-xs"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" /> Online Class
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("Offline")}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 border transition-all ${
                      mode === "Offline"
                        ? "bg-[#6e1a24] text-white border-[#6e1a24] shadow-xs"
                        : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" /> Offline Center
                  </button>
                </div>
              </div>

              {/* Quick Action Bar */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-2">
                <Button
                  type="button"
                  onClick={handlePrint}
                  className="w-full bg-[#6e1a24] hover:bg-[#54121a] text-white text-xs gap-2 py-2 font-semibold shadow-xs"
                >
                  <Printer className="w-4 h-4" /> Print / Save as PDF
                </Button>

                <a
                  href={generatorUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({
                    variant: "secondary",
                    size: "sm",
                    className: "w-full text-xs gap-2",
                  })}
                >
                  <Download className="w-4 h-4 text-amber-600" /> Export High-Res PNG &amp; PDF
                </a>
              </div>
            </CardContent>
          </Card>

          {/* Institutional Info Footnote */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
            <div className="font-semibold text-slate-800 dark:text-slate-200">
              Institutional Accreditation
            </div>
            <div>Strategic Mind Chess Pvt. Ltd. · CIN: U85410UP2026PTC241611</div>
            <div>Incubated at BASIC, Gate No. 3, Bundelkhand University, Jhansi</div>
            <div>Authorized Signatory: Adhish Kesarwani (Co-Founder &amp; Head Coach)</div>
          </div>
        </div>

        {/* Right Column: Live Interactive Preview & History */}
        <div className="lg:col-span-7 space-y-6">
          {/* Live Preview Card */}
          <Card className="border border-slate-200 dark:border-slate-800 overflow-hidden shadow-md">
            <CardHeader className="py-3 px-4 bg-slate-50 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Live Certificate Preview (A4 Canvas)
                </span>
              </div>
              <a
                href={generatorUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold hover:underline flex items-center gap-1"
              >
                Open in new tab <ExternalLink className="w-3 h-3" />
              </a>
            </CardHeader>
            <CardContent className="p-0 bg-slate-100 dark:bg-slate-950 flex justify-center items-center">
              <iframe
                ref={iframeRef}
                key={generatorUrl}
                src={generatorUrl}
                title="Certificate Generator Preview"
                className="w-full h-[620px] border-none bg-transparent"
              />
            </CardContent>
          </Card>

          {/* Recent Issued Certificates Table */}
          {recentCertificates.length > 0 && (
            <Card className="border border-slate-200 dark:border-slate-800">
              <CardHeader className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" /> Recently Issued SMC Certificates
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto">
                  {recentCertificates.map((c) => (
                    <div
                      key={c.id}
                      className="p-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-900/50 transition-colors"
                    >
                      <div>
                        <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          {c.studentName}
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                            {c.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-2 font-mono">
                          <span>{c.certificateNumber}</span>
                          <span>·</span>
                          <span>{c.issueDate}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => loadCertificate(c)}
                          className="text-xs h-7 px-2 text-amber-700 dark:text-amber-400 hover:bg-amber-50"
                        >
                          Load
                        </Button>
                        <a
                          href={`/certificate-generator.html?name=${encodeURIComponent(
                            c.studentName
                          )}&serial=${encodeURIComponent(
                            c.certificateNumber
                          )}&date=${encodeURIComponent(c.issueDate)}&level=${encodeURIComponent(
                            c.title
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={buttonVariants({
                            variant: "secondary",
                            size: "sm",
                            className: "text-xs h-7 px-2",
                          })}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
