"use client";

import React, { useRef, useState, useMemo } from 'react';
import type { DirectoryInvigilator } from '@/lib/types';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  Upload,
  Download,
  UserPlus,
  Trash2,
  Edit2,
  Users,
  User,
  Mail,
  Phone,
  Briefcase,
  BookUser,
  Plus,
  Search,
  AlertCircle,
  Save,
  CloudUpload,
  Loader2,
  Calendar,
  GripVertical
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import * as XLSX from 'xlsx';
import { useAllotment } from '@/lib/allotment-context';
import { useAuth } from '@/lib/auth-context';
import { uploadUserFile } from '@/lib/storage-service';
import { cn, formatWorkingDaysSummary } from '@/lib/utils';
import { SetWorkingDaysDialog } from './set-working-days-dialog';

const directoryInvigilatorSchema = z.object({
  name: z.string().min(1, "Name is required."),
  gender: z.enum(['M', 'F']).optional(),
  designation: z.string().min(1, "Designation is required."),
  mobile: z.string().refine((v) => !v.trim() || /^\d{10}$/.test(v.trim()), "Must be a 10-digit number."),
  email: z.string().refine((v) => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), "Invalid email address."),
});

type FormValues = z.infer<typeof directoryInvigilatorSchema>;

export function InvigilatorDirectory() {
  const { toast } = useToast();
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    directoryInvigilators,
    addDirectoryInvigilator,
    addDirectoryInvigilatorsBulk,
    updateDirectoryInvigilator,
    deleteDirectoryInvigilator,
    reorderDirectoryInvigilators,
    clearDirectoryInvigilators,
    saveDirectoryToCloud,
    isDirectoryCloudSynced
  } = useAllotment();

  // Search filter query
  const [searchQuery, setSearchQuery] = useState('');

  // Clear all confirmation dialog
  const [isClearAllAlertOpen, setIsClearAllAlertOpen] = useState(false);

  // Save directory confirmation dialog & loading state
  const [isSaveAlertOpen, setIsSaveAlertOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Edit dialog state
  const [editingInvigilator, setEditingInvigilator] = useState<DirectoryInvigilator | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  // Working days dialog state
  const [workingDaysTarget, setWorkingDaysTarget] = useState<DirectoryInvigilator | null>(null);
  const [isWorkingDaysDialogOpen, setIsWorkingDaysDialogOpen] = useState(false);

  // Drag-and-drop row reordering state (bound strictly to grip handle)
  const dragArmedIdRef = useRef<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; position: 'above' | 'below' } | null>(null);
  const isSearchActive = searchQuery.trim().length > 0;

  const handleRowDragStart = (e: React.DragEvent<HTMLTableRowElement>, id: string) => {
    if (isSearchActive || dragArmedIdRef.current !== id) {
      e.preventDefault();
      return;
    }
    setDraggingId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleRowDragOver = (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    if (isSearchActive || !draggingId || draggingId === targetId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const position: 'above' | 'below' = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    if (!dropTarget || dropTarget.id !== targetId || dropTarget.position !== position) {
      setDropTarget({ id: targetId, position });
    }
  };

  const handleRowDrop = async (e: React.DragEvent<HTMLTableRowElement>, targetId: string) => {
    e.preventDefault();
    const sourceId = draggingId || e.dataTransfer.getData('text/plain');
    const placement = dropTarget?.id === targetId ? dropTarget.position : 'below';

    dragArmedIdRef.current = null;
    setDraggingId(null);
    setDropTarget(null);

    if (isSearchActive || !sourceId || sourceId === targetId) return;

    const current = [...directoryInvigilators];
    const fromIndex = current.findIndex((item) => item.id === sourceId);
    const targetIndex = current.findIndex((item) => item.id === targetId);
    if (fromIndex < 0 || targetIndex < 0) return;

    const [moved] = current.splice(fromIndex, 1);
    let insertIndex = current.findIndex((item) => item.id === targetId);
    if (placement === 'below') insertIndex += 1;
    current.splice(insertIndex, 0, moved);

    const res = await reorderDirectoryInvigilators(current);
    if (!res.success) {
      toast({
        variant: "destructive",
        title: "Reorder Failed",
        description: res.error || "Could not save the updated row order to Supabase.",
      });
    }
  };

  const handleRowDragEnd = () => {
    dragArmedIdRef.current = null;
    setDraggingId(null);
    setDropTarget(null);
  };

  const handleOpenWorkingDays = (inv: DirectoryInvigilator) => {
    setWorkingDaysTarget(inv);
    setIsWorkingDaysDialogOpen(true);
  };

  const handleSaveWorkingDays = (invigilatorId: string, workingDays: string[]) => {
    updateDirectoryInvigilator(invigilatorId, { workingDays });
    toast({
      title: "Working Days Saved",
      description: `Working days for ${workingDaysTarget?.name || 'faculty'} have been updated.`,
    });
  };

  // Main Add Form
  const form = useForm<FormValues>({
    resolver: zodResolver(directoryInvigilatorSchema),
    defaultValues: { name: '', gender: undefined, designation: '', mobile: '', email: '' },
  });

  // Edit Form
  const editForm = useForm<FormValues>({
    resolver: zodResolver(directoryInvigilatorSchema),
    defaultValues: { name: '', gender: undefined, designation: '', mobile: '', email: '' },
  });

  const filteredInvigilators = useMemo(() => {
    if (!searchQuery.trim()) return directoryInvigilators;
    const q = searchQuery.toLowerCase().trim();
    return directoryInvigilators.filter(inv =>
      inv.name.toLowerCase().includes(q) ||
      inv.designation.toLowerCase().includes(q) ||
      inv.email.toLowerCase().includes(q) ||
      inv.mobile.includes(q)
    );
  }, [directoryInvigilators, searchQuery]);

  const normalizeInvName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

  // Submit manual entry (strictly block duplicate names, case-insensitive)
  function onSubmit(values: FormValues) {
    const cleanName = values.name.trim();
    const normNew = normalizeInvName(cleanName);
    const duplicate = directoryInvigilators.find((inv) => normalizeInvName(inv.name) === normNew);
    if (duplicate) {
      toast({
        variant: "destructive",
        title: "Duplicate Name Not Allowed",
        description: `"${duplicate.name}" already exists in Directory Records. Invigilator names must be unique.`,
      });
      return;
    }

    addDirectoryInvigilator({
      ...values,
      name: cleanName,
      mobile: values.mobile.trim(),
      email: values.email.trim(),
    });
    toast({
      title: "Invigilator Added to Directory",
      description: `${cleanName} has been permanently saved to your directory.`,
    });
    form.reset();
  }

  // Open Edit Dialog
  const handleOpenEdit = (inv: DirectoryInvigilator) => {
    setEditingInvigilator(inv);
    editForm.reset({
      name: inv.name,
      gender: inv.gender,
      designation: inv.designation,
      mobile: inv.mobile,
      email: inv.email,
    });
    setIsEditDialogOpen(true);
  };

  // One-click Gender selection directly from Directory Records row
  const handleGenderChange = (inv: DirectoryInvigilator, value: string) => {
    const nextGender: 'M' | 'F' | undefined = value === 'M' || value === 'F' ? value : undefined;
    updateDirectoryInvigilator(inv.id, { gender: nextGender });
  };

  // Submit Edit (strictly block renaming to an existing duplicate name)
  function onEditSubmit(values: FormValues) {
    if (!editingInvigilator) return;
    const cleanName = values.name.trim();
    const normNew = normalizeInvName(cleanName);
    const duplicate = directoryInvigilators.find(
      (inv) => inv.id !== editingInvigilator.id && normalizeInvName(inv.name) === normNew
    );
    if (duplicate) {
      toast({
        variant: "destructive",
        title: "Duplicate Name Not Allowed",
        description: `"${duplicate.name}" already exists in Directory Records. Invigilator names must be unique.`,
      });
      return;
    }

    updateDirectoryInvigilator(editingInvigilator.id, {
      ...values,
      name: cleanName,
      mobile: values.mobile.trim(),
      email: values.email.trim(),
    });
    toast({
      title: "Invigilator Updated",
      description: `Details for ${cleanName} have been updated.`,
    });
    setIsEditDialogOpen(false);
    setEditingInvigilator(null);
  }

  // Delete single row (awaited against Supabase with real error surfacing)
  const handleDeleteRow = async (id: string, name: string) => {
    const res = await deleteDirectoryInvigilator(id);
    if (!res.success) {
      toast({
        variant: "destructive",
        title: "Delete Failed",
        description: res.error || `Could not permanently delete ${name} from Supabase.`,
      });
      return;
    }
    toast({
      title: "Removed from Directory",
      description: `${name} was permanently removed from your directory.`,
    });
  };

  // Clear all
  const handleClearAll = () => {
    clearDirectoryInvigilators();
    setIsClearAllAlertOpen(false);
    toast({
      title: "Directory Cleared",
      description: "All invigilator records have been removed from your directory.",
    });
  };

  // Save directory permanently to user account
  const handleSaveDirectory = async () => {
    if (directoryInvigilators.length === 0) {
      toast({
        variant: "destructive",
        title: "Directory is Empty",
        description: "Please add faculty members before saving.",
      });
      return;
    }

    setIsSaving(true);
    try {
      const res = await saveDirectoryToCloud();
      if (res.success) {
        toast({
          title: "Directory Saved to Account",
          description: user?.email
            ? `${directoryInvigilators.length} faculty member${directoryInvigilators.length === 1 ? '' : 's'} permanently saved to your account (${user.email}).`
            : `${directoryInvigilators.length} faculty member${directoryInvigilators.length === 1 ? '' : 's'} saved to local storage.`,
        });
        setIsSaveAlertOpen(false);
      } else {
        toast({
          variant: "destructive",
          title: "Save Failed",
          description: "Could not save to cloud account. Please check your internet connection.",
        });
      }
    } catch (err) {
      console.error("Save directory error:", err);
      toast({
        variant: "destructive",
        title: "Save Failed",
        description: "An unexpected error occurred while saving the directory.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Bulk Excel Upload
  const handleBulkUploadClick = () => {
    fileInputRef.current?.click();
  };

  // Dual-purpose Export to Excel (exports current records in sort_order, or clean template if empty)
  const handleExportToExcel = () => {
    try {
      const headers = ['Sl. No.', 'Name', 'Gender', 'Designation', 'Mobile Number', 'Email ID'];
      const ordered = [...directoryInvigilators].sort((a, b) => {
        const oa = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const ob = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        return oa - ob;
      });

      const rows = ordered.map((inv, idx) => [
        idx + 1,
        inv.name || '',
        inv.gender === 'M' || inv.gender === 'F' ? inv.gender : '',
        inv.designation || '',
        inv.mobile || '',
        inv.email || '',
      ]);

      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      ws['!cols'] = [
        { wch: 8 },
        { wch: 28 },
        { wch: 10 },
        { wch: 30 },
        { wch: 16 },
        { wch: 32 },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Invigilator Directory');
      XLSX.writeFile(wb, 'Invigilator_Directory.xlsx');

      toast({
        title: ordered.length > 0 ? 'Exported to Excel' : 'Template Downloaded',
        description:
          ordered.length > 0
            ? `${ordered.length} invigilator record${ordered.length === 1 ? '' : 's'} exported to Invigilator_Directory.xlsx.`
            : 'Blank template downloaded (Invigilator_Directory.xlsx) with standardized headers ready to fill and import.',
      });
    } catch (err: any) {
      console.error('Export to Excel error:', err);
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: err?.message || 'Could not generate the Excel file.',
      });
    }
  };

  const getColumnValue = (row: any, keys: string[]): any => {
    const rowKeys = Object.keys(row);
    for (const key of keys) {
      const lowerKey = key.toLowerCase().replace(/[^a-z0-9]/gi, '');
      const foundKey = rowKeys.find(rk => rk.toLowerCase().replace(/[^a-z0-9]/gi, '') === lowerKey);
      if (foundKey && row[foundKey] !== null && row[foundKey] !== undefined) {
        return row[foundKey];
      }
    }
    return null;
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const rawRows = XLSX.utils.sheet_to_json<any[]>(worksheet, { header: 1, defval: '' });

        const normalizeHeader = (val: any): string =>
          String(val ?? '').toLowerCase().replace(/[^a-z0-9]/gi, '');

        // Auto-detect header row (handles optional title/banner rows above header)
        let headerRowIdx = -1;
        const maxScan = Math.min(20, rawRows.length);
        for (let r = 0; r < maxScan; r++) {
          const row = rawRows[r] || [];
          const normCells = row.map(normalizeHeader);
          const hasName = normCells.some((c) =>
            ['name', 'invigilatorsname', 'invigilatorname', 'facultyname', 'staffname', 'faculty'].includes(c)
          );
          const hasOther = normCells.some((c) =>
            ['slno', 'sno', 'srno', 'serialno', 'serialnumber', 'gender', 'designation', 'department', 'designationdepartment', 'dept', 'mobile', 'mobilenumber', 'mobileno', 'phone', 'phonenumber', 'email', 'emailid', 'emailaddress'].includes(c)
          );
          if (hasName && hasOther) {
            headerRowIdx = r;
            break;
          }
        }

        const findColIdx = (headers: string[], aliases: string[]): number => {
          const normAliases = aliases.map(normalizeHeader);
          return headers.findIndex((h) => normAliases.includes(h));
        };

        let nameIdx = -1;
        let genderIdx = -1;
        let designationIdx = -1;
        let mobileIdx = -1;
        let emailIdx = -1;
        let daysIdx = -1;
        let dataStartRow = 0;

        if (headerRowIdx >= 0) {
          const normHeaders = (rawRows[headerRowIdx] || []).map(normalizeHeader);
          nameIdx = findColIdx(normHeaders, ["Name", "Invigilator's Name", "Invigilator Name", "Faculty Name", "Staff Name", "Faculty"]);
          genderIdx = findColIdx(normHeaders, ["Gender", "Sex", "M/F", "Salutation"]);
          designationIdx = findColIdx(normHeaders, ["Designation/Department", "Designation / Department", "Designation", "Department", "Dept"]);
          mobileIdx = findColIdx(normHeaders, ["Mobile Number", "Mobile", "Mobile No", "Phone Number", "Phone", "Contact", "Phone No", "Contact No", "Contact Number"]);
          emailIdx = findColIdx(normHeaders, ["Email ID", "E-Mail ID", "Email", "E-Mail", "Email Address", "Mail"]);
          daysIdx = findColIdx(normHeaders, ["Working Days", "Availability", "Available Days", "Days", "WorkingDays"]);
          dataStartRow = headerRowIdx + 1;
        } else {
          // Positional fallback for: Sl No | Name | Gender | Designation/Department | Mobile Number | Email ID
          nameIdx = 1;
          genderIdx = 2;
          designationIdx = 3;
          mobileIdx = 4;
          emailIdx = 5;
          dataStartRow = 0;
        }

        const newItems: Omit<DirectoryInvigilator, 'id'>[] = [];
        for (let r = dataStartRow; r < rawRows.length; r++) {
          const cells = rawRows[r] || [];
          const name = nameIdx >= 0 ? String(cells[nameIdx] ?? '').trim() : '';
          if (!name) continue;
          // Skip repeated header row if present
          if (normalizeHeader(name) === 'name' || normalizeHeader(name) === 'invigilatorname') continue;

          const rawGender = genderIdx >= 0 ? String(cells[genderIdx] ?? '').trim().toUpperCase() : '';
          const gender: 'M' | 'F' | undefined =
            rawGender === 'M' || rawGender === 'MALE'
              ? 'M'
              : rawGender === 'F' || rawGender === 'FEMALE'
              ? 'F'
              : undefined;

          const designation = designationIdx >= 0 ? String(cells[designationIdx] ?? '').trim() : '';
          const rawMobile = mobileIdx >= 0 ? String(cells[mobileIdx] ?? '').replace(/\D/g, '').trim() : '';
          const rawEmail = emailIdx >= 0 ? String(cells[emailIdx] ?? '').trim() : '';
          const rawDays = daysIdx >= 0 ? String(cells[daysIdx] ?? '').trim() : '';

          let workingDays: string[] | undefined = undefined;
          if (rawDays) {
            const dayCandidates = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
            const matched = dayCandidates.filter(d =>
              rawDays.toLowerCase().includes(d.toLowerCase()) ||
              rawDays.toLowerCase().includes(d.slice(0, 3).toLowerCase())
            );
            if (matched.length > 0) {
              workingDays = matched;
            }
          }

          newItems.push({
            name,
            gender,
            designation: designation || 'Faculty',
            mobile: rawMobile.length >= 10 ? rawMobile.slice(-10) : rawMobile,
            email: rawEmail,
            workingDays,
          });
        }

        if (newItems.length === 0) {
          throw new Error("No valid faculty records found in the Excel file.");
        }

        // Await Supabase persistence before confirming success — never silently drop errors
        const importRes = await addDirectoryInvigilatorsBulk(newItems);
        if (!importRes.success) {
          toast({
            variant: "destructive",
            title: "Import Failed — Not Saved to Database",
            description: importRes.error || "Supabase rejected the directory update. Existing records have been preserved.",
          });
          return;
        }

        // Save uploaded Excel file to Supabase Storage per user (non-blocking backup)
        if (user?.id) {
          uploadUserFile({
            file,
            fileName: file.name,
            fileType: 'excel',
            category: 'upload',
            subCategory: 'invigilators',
            userId: user.id,
            metadata: {
              directoryCount: newItems.length,
              added: importRes.added,
              updated: importRes.updated,
              isInvigilatorDirectory: true,
            },
          }).then(({ error }) => {
            if (!error) {
              toast({
                title: "Cloud Backup Complete",
                description: `"${file.name}" was successfully saved to your cloud storage.`,
              });
            }
          });
        }

        const summaryParts: string[] = [];
        if (importRes.added > 0) summaryParts.push(`${importRes.added} added`);
        if (importRes.updated > 0) summaryParts.push(`${importRes.updated} updated`);
        toast({
          title: "Bulk Import Saved to Supabase",
          description: `${summaryParts.join(', ') || `${newItems.length} processed`} and permanently saved to your directory.`,
        });
      } catch (error: any) {
        console.error("Error processing Excel file:", error);
        toast({
          variant: "destructive",
          title: "Import Failed",
          description: error?.message || "Could not parse the Excel file. Please ensure columns: Name, Gender (optional), Designation, Mobile Number, Email ID.",
        });
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsArrayBuffer(file);
  };

  return (
    <div className="space-y-6">
      {/* Page Header Banner */}
      <div className="space-y-1">
        <h1 className="text-2xl font-bold font-headline tracking-tight text-slate-900 dark:text-white">
          Invigilator Directory
        </h1>
      </div>

      {/* Main Form Card: "Invigilator Directory" */}
      <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
        <div className="h-[3px] w-full bg-gradient-to-r from-[#6342e8] via-[#8b5cf6] to-[#f59e0b]" />

        <CardHeader className="pb-4 pt-6 px-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-[#6342e8] dark:text-purple-400">
                <BookUser className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="font-headline text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  Invigilator Directory
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Enter faculty credentials or import in bulk using an Excel spreadsheet
                </CardDescription>
              </div>
            </div>

            {/* Clear All Details Button */}
            <AlertDialog open={isClearAllAlertOpen} onOpenChange={setIsClearAllAlertOpen}>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={directoryInvigilators.length === 0}
                  className="border-rose-200 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-900/50 dark:text-rose-400 dark:hover:bg-rose-950/50 font-medium text-xs rounded-xl shadow-2xs transition-all h-8 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Clear All Details
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="rounded-2xl border-slate-200 dark:border-slate-800">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-lg font-bold text-slate-900 dark:text-white">
                    Clear All Directory Records?
                  </AlertDialogTitle>
                  <AlertDialogDescription className="text-sm text-slate-500 dark:text-slate-400">
                    Are you sure you want to clear all {directoryInvigilators.length} registered faculty members from your directory? This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="gap-2 sm:gap-2">
                  <AlertDialogCancel className="rounded-xl">Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleClearAll}
                    className="bg-rose-600 hover:bg-rose-700 text-white rounded-xl"
                  >
                    Clear All Details
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </CardHeader>

        <CardContent className="px-6 pb-6 pt-2">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
              {/* Input Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
                {/* 1. Name */}
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <div className="flex items-center gap-2 text-[#6342e8] dark:text-purple-400 text-xs font-semibold">
                        <User className="h-4 w-4" />
                        <span className="text-slate-700 dark:text-slate-300">Invigilator&apos;s Name</span>
                      </div>
                      <FormControl>
                        <Input
                          placeholder="e.g. Lokesh D"
                          {...field}
                          className="bg-slate-50/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 focus-visible:border-[#6342e8] focus-visible:ring-[#6342e8]/20 transition-all rounded-xl h-10 font-medium text-sm text-foreground"
                        />
                      </FormControl>
                      <FormMessage className="text-xs mt-1" />
                    </FormItem>
                  )}
                />

                {/* 1b. Gender (M / F quick toggle) */}
                <FormField
                  control={form.control}
                  name="gender"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <div className="flex items-center gap-2 text-[#6342e8] dark:text-purple-400 text-xs font-semibold">
                        <Users className="h-4 w-4" />
                        <span className="text-slate-700 dark:text-slate-300">Gender</span>
                      </div>
                      <FormControl>
                        <div className="inline-flex h-10 w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 p-1 gap-1">
                          <button
                            type="button"
                            onClick={() => field.onChange(field.value === 'M' ? undefined : 'M')}
                            className={cn(
                              "flex-1 rounded-lg text-xs font-bold transition-all",
                              field.value === 'M'
                                ? "bg-indigo-600 text-white shadow-xs"
                                : "text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                            )}
                            aria-pressed={field.value === 'M'}
                            title="Male (Mr.)"
                          >
                            M
                          </button>
                          <button
                            type="button"
                            onClick={() => field.onChange(field.value === 'F' ? undefined : 'F')}
                            className={cn(
                              "flex-1 rounded-lg text-xs font-bold transition-all",
                              field.value === 'F'
                                ? "bg-pink-600 text-white shadow-xs"
                                : "text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                            )}
                            aria-pressed={field.value === 'F'}
                            title="Female (Ms.)"
                          >
                            F
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage className="text-xs mt-1" />
                    </FormItem>
                  )}
                />

                {/* 2. Designation / Department */}
                <FormField
                  control={form.control}
                  name="designation"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <div className="flex items-center gap-2 text-[#6342e8] dark:text-purple-400 text-xs font-semibold">
                        <Briefcase className="h-4 w-4" />
                        <span className="text-slate-700 dark:text-slate-300">Designation / Department</span>
                      </div>
                      <FormControl>
                        <Input
                          placeholder="e.g. Lecturer in English"
                          {...field}
                          className="bg-slate-50/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 focus-visible:border-[#6342e8] focus-visible:ring-[#6342e8]/20 transition-all rounded-xl h-10 font-medium text-sm text-foreground"
                        />
                      </FormControl>
                      <FormMessage className="text-xs mt-1" />
                    </FormItem>
                  )}
                />

                {/* 3. Mobile No */}
                <FormField
                  control={form.control}
                  name="mobile"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <div className="flex items-center gap-2 text-[#6342e8] dark:text-purple-400 text-xs font-semibold">
                        <Phone className="h-4 w-4" />
                        <span className="text-slate-700 dark:text-slate-300">Mobile No</span>
                      </div>
                      <FormControl>
                        <Input
                          placeholder="e.g. 9876543210"
                          {...field}
                          className="bg-slate-50/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 focus-visible:border-[#6342e8] focus-visible:ring-[#6342e8]/20 transition-all rounded-xl h-10 font-medium text-sm text-foreground"
                        />
                      </FormControl>
                      <FormMessage className="text-xs mt-1" />
                    </FormItem>
                  )}
                />

                {/* 4. E-Mail ID */}
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem className="space-y-2">
                      <div className="flex items-center gap-2 text-[#6342e8] dark:text-purple-400 text-xs font-semibold">
                        <Mail className="h-4 w-4" />
                        <span className="text-slate-700 dark:text-slate-300">E-Mail ID</span>
                      </div>
                      <FormControl>
                        <Input
                          placeholder="e.g. lokesh@gmail.com"
                          {...field}
                          className="bg-slate-50/50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 focus-visible:border-[#6342e8] focus-visible:ring-[#6342e8]/20 transition-all rounded-xl h-10 font-medium text-sm text-foreground"
                        />
                      </FormControl>
                      <FormMessage className="text-xs mt-1" />
                    </FormItem>
                  )}
                />
              </div>

              {/* Action Buttons: "Add Invigilator" OR "Import from Excel" */}
              <div className="flex flex-wrap items-center justify-end gap-3 pt-4">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  className="hidden"
                  accept=".xlsx, .xls, .csv"
                />
                <Button
                  type="submit"
                  className="bg-[#6342e8] hover:bg-[#5232d6] text-white font-semibold shadow-xs rounded-xl px-5 py-2.5 transition-all text-sm flex items-center gap-2"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Invigilator</span>
                </Button>
                <span className="text-xs uppercase font-bold text-slate-400 px-1">OR</span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleBulkUploadClick}
                  className="border border-purple-300 dark:border-purple-800 text-[#6342e8] dark:text-purple-300 bg-purple-50/50 dark:bg-purple-950/30 hover:bg-purple-100/70 font-semibold rounded-xl px-5 py-2.5 shadow-2xs transition-all text-sm flex items-center gap-2"
                >
                  <Upload className="h-4 w-4" />
                  <span>Import from Excel</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportToExcel}
                  title={directoryInvigilators.length > 0 ? "Export current directory records to Excel" : "Download blank Excel import template"}
                  className="border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30 hover:bg-emerald-100/70 dark:hover:bg-emerald-950/60 font-semibold rounded-xl px-5 py-2.5 shadow-2xs transition-all text-sm flex items-center gap-2"
                >
                  <Download className="h-4 w-4" />
                  <span>Export to Excel</span>
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      {/* Directory Roster Card */}
      <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
        <CardHeader className="pb-4 pt-6 px-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-[#6342e8] dark:text-purple-400">
                <Users className="h-5 w-5" />
              </div>
              <div className="flex items-center gap-3">
                <CardTitle className="font-headline text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  Directory Records
                </CardTitle>
                <Badge
                  variant="secondary"
                  className="bg-purple-100 dark:bg-purple-950/80 text-[#6342e8] dark:text-purple-300 border-none font-bold text-xs px-2.5 py-0.5 rounded-full"
                >
                  {directoryInvigilators.length} {directoryInvigilators.length === 1 ? 'Faculty Member' : 'Faculty Members'}
                </Badge>
              </div>
            </div>

            {/* Actions: Search & Save Directory */}
            <div className="flex flex-wrap items-center gap-2">
              {directoryInvigilators.length > 0 && (
                <div className="relative w-full sm:w-56">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <Input
                    placeholder="Search faculty..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-8 text-xs rounded-xl bg-slate-50/60 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800"
                  />
                </div>
              )}

              <Button
                type="button"
                size="sm"
                onClick={() => setIsSaveAlertOpen(true)}
                disabled={directoryInvigilators.length === 0 || isSaving}
                className="bg-[#6342e8] hover:bg-[#5232d6] text-white font-semibold text-xs px-3.5 h-8 rounded-xl shadow-xs transition-all flex items-center gap-1.5 shrink-0 disabled:opacity-40"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>Save Directory</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-6 pb-6 pt-0">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-2xs">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#f8f9fc] dark:bg-slate-800/60 hover:bg-[#f8f9fc] border-b border-slate-200/80 dark:border-slate-800">
                  <TableHead className="w-8 px-1 text-center" aria-label="Reorder" />
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 w-12 text-center">#</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Name</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center w-24">Gender</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Designation / Department</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Mobile No</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">E-Mail ID</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center min-w-36">Working Days</TableHead>
                  <TableHead className="font-bold text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 text-right w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvigilators.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-12">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <BookUser className="h-8 w-8 text-slate-300 dark:text-slate-600" />
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                          {searchQuery ? "No matching faculty found" : "No invigilators in directory yet"}
                        </p>
                        <p className="text-xs text-slate-400 max-w-sm text-center">
                          {searchQuery
                            ? "Try searching with a different name, department, or email."
                            : "Add faculty members above manually or import an Excel spreadsheet to start your permanent directory."}
                        </p>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredInvigilators.map((inv, index) => (
                    <TableRow
                      key={inv.id}
                      draggable={!isSearchActive}
                      onDragStart={(e) => handleRowDragStart(e, inv.id)}
                      onDragOver={(e) => handleRowDragOver(e, inv.id)}
                      onDrop={(e) => handleRowDrop(e, inv.id)}
                      onDragEnd={handleRowDragEnd}
                      className={cn(
                        "relative transition-all duration-150 ease-out hover:bg-slate-50/70 dark:hover:bg-slate-800/40",
                        index % 2 === 1 && "bg-slate-50/30 dark:bg-slate-800/20",
                        draggingId === inv.id && "opacity-45 bg-purple-100/50 dark:bg-purple-950/40 ring-1 ring-inset ring-purple-500/70 shadow-md scale-[1.005]",
                        dropTarget?.id === inv.id && dropTarget.position === 'above' && "border-t-2 border-t-[#7c3aed] dark:border-t-[#a78bfa]",
                        dropTarget?.id === inv.id && dropTarget.position === 'below' && "border-b-2 border-b-[#7c3aed] dark:border-b-[#a78bfa]"
                      )}
                    >
                      <TableCell className="w-8 px-1 text-center align-middle">
                        <button
                          type="button"
                          onMouseDown={() => {
                            if (!isSearchActive) dragArmedIdRef.current = inv.id;
                          }}
                          onMouseUp={() => {
                            dragArmedIdRef.current = null;
                          }}
                          onTouchStart={() => {
                            if (!isSearchActive) dragArmedIdRef.current = inv.id;
                          }}
                          disabled={isSearchActive}
                          aria-label={`Drag to reorder ${inv.name}`}
                          title={isSearchActive ? "Clear search filter to reorder rows" : "Drag to reorder row"}
                          className={cn(
                            "inline-flex items-center justify-center h-7 w-6 rounded-md transition-colors",
                            isSearchActive
                              ? "text-slate-300 dark:text-slate-700 cursor-not-allowed"
                              : "text-slate-400 hover:text-[#6342e8] dark:hover:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/50 cursor-grab active:cursor-grabbing"
                          )}
                        >
                          <GripVertical className="h-4 w-4" />
                        </button>
                      </TableCell>
                      <TableCell className="text-center font-medium text-xs text-slate-500">
                        {index + 1}
                      </TableCell>
                      <TableCell className="font-semibold text-xs text-slate-900 dark:text-white">
                        {inv.name}
                      </TableCell>
                      <TableCell className="text-center">
                        <select
                          value={inv.gender || ''}
                          onChange={(e) => handleGenderChange(inv, e.target.value)}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select gender for ${inv.name}`}
                          title="Select Gender (M / F)"
                          className={cn(
                            "h-7 w-14 rounded-lg border text-xs font-bold text-center cursor-pointer outline-none transition-all focus:ring-2 focus:ring-offset-0 px-1",
                            inv.gender === 'M'
                              ? "bg-blue-600/15 text-blue-700 border-blue-400/70 dark:bg-blue-500/20 dark:text-blue-300 dark:border-blue-500/50 focus:ring-blue-500/40"
                              : inv.gender === 'F'
                              ? "bg-pink-600/15 text-pink-700 border-pink-400/70 dark:bg-pink-500/20 dark:text-pink-300 dark:border-pink-500/50 focus:ring-pink-500/40"
                              : "bg-slate-100/70 text-slate-500 border-slate-300/80 dark:bg-slate-800/70 dark:text-slate-400 dark:border-slate-700 focus:ring-purple-500/40"
                          )}
                        >
                          <option value="" className="bg-white dark:bg-slate-900 text-slate-500">—</option>
                          <option value="M" className="bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-300 font-bold">M</option>
                          <option value="F" className="bg-white dark:bg-slate-900 text-pink-600 dark:text-pink-300 font-bold">F</option>
                        </select>
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                        {inv.designation}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-300 font-mono">
                        {inv.mobile}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600 dark:text-slate-300">
                        {inv.email}
                      </TableCell>
                      <TableCell className="text-center">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenWorkingDays(inv)}
                          className={cn(
                            "h-7 text-xs font-semibold rounded-lg px-2.5 gap-1.5 transition-all shadow-2xs",
                            inv.workingDays && inv.workingDays.length > 0 && inv.workingDays.length < 6
                              ? "bg-purple-50 hover:bg-purple-100 text-[#6342e8] border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-900/50"
                              : inv.workingDays && inv.workingDays.length === 0
                              ? "bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-900/50"
                              : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700"
                          )}
                          title="Click to configure weekly working days"
                        >
                          <Calendar className="h-3 w-3 shrink-0" />
                          <span>{formatWorkingDaysSummary(inv.workingDays)}</span>
                        </Button>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {/* Edit Button */}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEdit(inv)}
                            className="h-7 w-7 text-slate-500 hover:text-[#6342e8] hover:bg-purple-50 dark:hover:bg-purple-950/50 rounded-lg transition-colors"
                            title="Edit Invigilator"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>

                          {/* Delete Button */}
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleDeleteRow(inv.id, inv.name)}
                            className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                            title="Delete Invigilator"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

        </CardContent>
      </Card>

      {/* Save Directory Confirmation Dialog */}
      <AlertDialog open={isSaveAlertOpen} onOpenChange={setIsSaveAlertOpen}>
        <AlertDialogContent className="rounded-2xl border-slate-200 dark:border-slate-800">
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-1">
              <div className="p-2.5 rounded-xl bg-purple-100 dark:bg-purple-950/70 text-[#6342e8] dark:text-purple-400">
                <CloudUpload className="h-5 w-5" />
              </div>
              <div>
                <AlertDialogTitle className="text-lg font-bold text-slate-900 dark:text-white">
                  Save Directory to Account?
                </AlertDialogTitle>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Permanent cloud storage
                </div>
              </div>
            </div>
            <AlertDialogDescription asChild>
              <div className="text-sm text-slate-600 dark:text-slate-400 space-y-2 pt-2">
                <div>
                  Are you sure you want to permanently save this list of <strong className="text-slate-900 dark:text-white">{directoryInvigilators.length} faculty member{directoryInvigilators.length === 1 ? '' : 's'}</strong> to your account?
                </div>
                {user?.email ? (
                  <div className="text-xs bg-purple-50 dark:bg-purple-950/40 p-3 rounded-xl border border-purple-200/60 dark:border-purple-900/40 text-purple-950 dark:text-purple-300 space-y-1">
                    <div>Account: <strong className="font-semibold text-[#6342e8] dark:text-purple-300">{user.email}</strong></div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Once saved, these faculty records will be permanently preserved in your account and accessible from any device or browser whenever you allocate duties.
                    </div>
                  </div>
                ) : (
                  <div className="text-xs bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-200/60 text-amber-800 dark:text-amber-300">
                    You are currently in guest mode. This directory will be saved to your local browser storage. Log in to permanently attach it to your account.
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2 pt-2">
            <AlertDialogCancel disabled={isSaving} className="rounded-xl">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isSaving}
              onClick={handleSaveDirectory}
              className="bg-[#6342e8] hover:bg-[#5232d6] text-white rounded-xl font-semibold flex items-center gap-2"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  <span>Confirm & Save Permanently</span>
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Edit Invigilator Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="rounded-2xl border-slate-200 dark:border-slate-800 sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 dark:text-white">
              Edit Faculty Details
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update credentials for {editingInvigilator?.name}.
            </DialogDescription>
          </DialogHeader>

          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="space-y-4 pt-2">
              <FormField
                control={editForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-semibold text-slate-700 dark:text-slate-300">Name</FormLabel>
                    <FormControl>
                      <Input {...field} className="rounded-xl h-9 text-xs" />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={editForm.control}
                name="gender"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-semibold text-slate-700 dark:text-slate-300">Gender (for email salutation)</FormLabel>
                    <FormControl>
                      <div className="inline-flex h-9 w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => field.onChange(field.value === 'M' ? undefined : 'M')}
                          aria-pressed={field.value === 'M'}
                          className={cn(
                            "flex-1 rounded-lg text-xs font-bold transition-all",
                            field.value === 'M'
                              ? "bg-indigo-600 text-white shadow-2xs"
                              : "text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                          )}
                        >
                          M — Male (Mr.)
                        </button>
                        <button
                          type="button"
                          onClick={() => field.onChange(field.value === 'F' ? undefined : 'F')}
                          aria-pressed={field.value === 'F'}
                          className={cn(
                            "flex-1 rounded-lg text-xs font-bold transition-all",
                            field.value === 'F'
                              ? "bg-pink-600 text-white shadow-2xs"
                              : "text-slate-500 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-700/60"
                          )}
                        >
                          F — Female (Ms.)
                        </button>
                      </div>
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={editForm.control}
                name="designation"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-semibold text-slate-700 dark:text-slate-300">Designation / Department</FormLabel>
                    <FormControl>
                      <Input {...field} className="rounded-xl h-9 text-xs" />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={editForm.control}
                name="mobile"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-semibold text-slate-700 dark:text-slate-300">Mobile No</FormLabel>
                    <FormControl>
                      <Input {...field} className="rounded-xl h-9 text-xs" />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={editForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-semibold text-slate-700 dark:text-slate-300">E-Mail ID</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder="e.g. lokesh@gmail.com" className="rounded-xl h-9 text-xs" />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />

              <DialogFooter className="pt-3 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditDialogOpen(false)}
                  className="rounded-xl text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-[#6342e8] hover:bg-[#5232d6] text-white rounded-xl text-xs font-semibold"
                >
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Set Working Days Dialog */}
      {workingDaysTarget && (
        <SetWorkingDaysDialog
          isOpen={isWorkingDaysDialogOpen}
          onClose={() => {
            setIsWorkingDaysDialogOpen(false);
            setWorkingDaysTarget(null);
          }}
          invigilator={workingDaysTarget}
          onSave={handleSaveWorkingDays}
        />
      )}
    </div>
  );
}
