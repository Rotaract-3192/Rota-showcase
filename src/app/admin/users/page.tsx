"use client";

import React, { useState, useEffect } from "react";
import AdminDataTable from "@/components/admin/AdminDataTable";
import { UserCircle, Shield, Mail, Loader2, Settings2, MoreHorizontal, Eye, Edit2, Trash2, RefreshCw, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DISTRICT_ZONES, isDistrictWideAdminRole } from "@/lib/zones";
import { apiUrl } from "@/lib/api";
import { useAuthContext } from "@/components/providers/auth-provider";

interface UserRoleRow {
  role: string;
  zone?: string;
  clubId?: string;
}

interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  clubId: string;
  clubName: string;
  homeClubZone?: string;
  role: string;
  roles: UserRoleRow[];
  zone?: string;
  status: 'Active' | 'Suspended' | 'Pending';
  joinedDate: string;
}

function normalizeEditRole(role: string) {
  const raw = String(role || "").trim().toLowerCase();
  if (!raw || raw === "no role") return "";
  if (raw.includes("vice") && raw.includes("president")) return "Vice President";
  if (raw === "president" || raw.startsWith("president")) return "President";
  if (raw.includes("secretary")) return "Secretary";
  if (raw === "zrr") return "ZRR";
  if (raw === "pr team") return "PR Team";
  if (raw === "drs") return "DRS";
  if (raw.includes("district admin")) return "District Admin";
  if (raw.includes("super admin")) return "Super Admin";
  return role;
}

export default function AdminUsersPage() {
  const { profileData } = useAuthContext();
  const canSeeRoleNotes =
    profileData?.roles.some((r) => isDistrictWideAdminRole(r.role)) ?? false;

  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [showRoleNotes, setShowRoleNotes] = useState(false);

  // Modal and invitation state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [clubs, setClubs] = useState<{ id: string; name: string; zone?: string | null }[]>([]);
  const [inviteForm, setInviteForm] = useState({
    name: "",
    email: "",
    phone: "",
    clubId: "",
    role: "President",
    zone: ""
  });
  const [inviting, setInviting] = useState(false);

  // CRUD state
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({
    first_name: "",
    last_name: "",
    phone: "",
    club_id: "",
    role: "President",
    zone: ""
  });
  const [saving, setSaving] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [relinkingId, setRelinkingId] = useState<string | null>(null);

  const fetchUsers = async () => {
    try {
      const res = await fetch(apiUrl('/api/admin/users'));
      if (!res.ok) throw new Error("Failed to fetch users");
      const data = await res.json();
      
      if (Array.isArray(data)) {
        const mapped = data.map((u: any) => {
          const roleRows: UserRoleRow[] = (u.member_roles || [])
            .filter((r: any) => {
              const role = String(r?.role || "").trim();
              return role && !/^no role$/i.test(role) && !/^member$/i.test(role);
            })
            .map((r: any) => ({
              role: String(r.role),
              zone: r.zone || "",
              clubId: r.club_id || "",
            }));
          const primary =
            roleRows.find((r) => r.role.toLowerCase() === "zrr") ||
            roleRows.find((r) => /president/i.test(r.role) && !/vice/i.test(r.role)) ||
            roleRows[0];
          return {
            id: u.id,
            name: `${u.first_name || ""} ${u.last_name || ""}`.trim() || "Unknown User",
            email: u.email || "",
            phone: u.phone || "",
            clubId: u.club_id || "",
            clubName: u.clubs?.name || "No Club Affiliation",
            homeClubZone: u.clubs?.zone || "",
            role: primary?.role || "No role",
            roles: roleRows,
            zone: primary?.zone || "",
            status: (u.auth_id?.startsWith("pending_") ? "Pending" : "Active") as 'Active' | 'Suspended' | 'Pending',
            joinedDate: u.created_at || new Date().toISOString()
          };
        });
        setUsers(mapped);
      }
    } catch (err) {
      console.error("Failed to load users:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchClubs = async () => {
    try {
      const res = await fetch(apiUrl('/api/clubs'));
      if (res.ok) {
        const data = await res.json();
        setClubs(data || []);
      }
    } catch (err) {
      console.error("Failed to load clubs:", err);
    }
  };

  useEffect(() => {
    fetchUsers();
    fetchClubs();
  }, []);

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteForm.name || !inviteForm.email || !inviteForm.role) {
      alert("Name, email, and role are required.");
      return;
    }
    if (inviteForm.role === "ZRR" && !inviteForm.zone) {
      alert("Select a zone for this ZRR.");
      return;
    }
    setInviting(true);
    try {
      const res = await fetch(apiUrl('/api/admin/users/invite'), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(inviteForm)
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to invite user");
      alert(json.message || "User access is ready on the portal.");
      setIsInviteModalOpen(false);
      setInviteForm({
        name: "",
        email: "",
        phone: "",
        clubId: "",
        role: "President",
        zone: ""
      });
      await fetchUsers();
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Failed to invite user");
    } finally {
      setInviting(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editForm.role) {
      alert("Select a role before saving.");
      return;
    }
    if (editForm.role.toLowerCase() === "zrr" && !editForm.zone) {
      alert("Select the zone this ZRR oversees (not their home club).");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(apiUrl('/api/admin/users'), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingUser.id,
          ...editForm
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to update user");
      }
      if (editForm.role && !json.role?.role) {
        throw new Error("Save returned success but no role was stored. Try again after deploy.");
      }
      setEditingUser(null);
      await fetchUsers();
      if (json.role?.role) {
        alert(`Saved ${json.role.role} for ${editingUser.name}.`);
      }
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Failed to update user");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (user: User) => {
    setUserToDelete(user);
  };

  const handleRelink = async (user: User) => {
    if (
      !confirm(
        `Resend portal invite to ${user.email}?\n\nThis clears their old login link and emails a fresh Clerk invite. They must sign in with this exact email.`
      )
    ) {
      return;
    }
    setRelinkingId(user.id);
    try {
      const res = await fetch(apiUrl("/api/admin/users/relink"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: user.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to resend invite");
      alert(json.message || `Invite sent to ${user.email}`);
      await fetchUsers();
    } catch (err: any) {
      alert(err.message || "Failed to resend invite");
    } finally {
      setRelinkingId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!userToDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/users?id=${userToDelete.id}`), {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete user");
      }
      setUserToDelete(null);
      await fetchUsers();
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Failed to delete user");
    } finally {
      setDeleting(false);
    }
  };

  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const filteredUsers = users.filter(user => {
    const matchesSearch = user.name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                          user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          user.clubName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole =
      roleFilter === "All" ||
      user.role === roleFilter ||
      (user.roles || []).some((r) => r.role === roleFilter);
    const matchesStatus = statusFilter === "All" || user.status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const uniqueRoles = Array.from(
    new Set(users.flatMap((u) => (u.roles?.length ? u.roles.map((r) => r.role) : [u.role])))
  ).sort();
  const uniqueStatuses = Array.from(new Set(users.map(u => u.status))).sort();

  const filterContent = isFilterOpen ? (
    <div className="flex flex-col sm:flex-row gap-4 animate-in fade-in slide-in-from-top-2 duration-200">
      <div className="flex flex-col gap-1.5 flex-1">
        <label className="text-[10px] uppercase font-bold text-slate-500 font-metadata tracking-wider">Role</label>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50"
        >
          <option value="All">All Roles</option>
          {uniqueRoles.map(role => (
            <option key={role} value={role}>{role}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5 flex-1">
        <label className="text-[10px] uppercase font-bold text-slate-500 font-metadata tracking-wider">Status</label>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-sm text-slate-200 focus:outline-none focus:border-electric-blue/50"
        >
          <option value="All">All Statuses</option>
          {uniqueStatuses.map(status => (
            <option key={status} value={status}>{status}</option>
          ))}
        </select>
      </div>
    </div>
  ) : null;

  return (
    <div className="flex flex-col gap-6 max-w-[1600px] mx-auto pb-12 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-headline text-3xl font-bold text-white tracking-tight">User Management</h1>
            {canSeeRoleNotes && (
              <button
                type="button"
                onClick={() => setShowRoleNotes((v) => !v)}
                className="p-1.5 rounded-full border border-electric-blue/30 bg-electric-blue/10 text-electric-blue hover:bg-electric-blue/20 transition-colors"
                title="Role & access instructions"
                aria-label="Role and access instructions"
              >
                <Info className="w-4 h-4" />
              </button>
            )}
          </div>
          <p className="text-slate-400 text-sm font-body mt-1">
            Manage roles, access, and accounts across the district.
          </p>
        </div>
        <button 
          onClick={() => setIsInviteModalOpen(true)}
          className="px-4 py-2 flex items-center gap-2 rounded-lg bg-electric-blue text-navy-deep hover:bg-ocean-glow text-xs font-bold transition-colors shadow-[0_0_15px_rgba(0,240,255,0.3)]"
        >
          <Shield className="w-4 h-4" />
          Invite User
        </button>
      </div>

      {canSeeRoleNotes && showRoleNotes && (
        <div className="rounded-xl border border-electric-blue/25 bg-electric-blue/5 p-4 relative">
          <button
            type="button"
            onClick={() => setShowRoleNotes(false)}
            className="absolute top-3 right-3 p-1 rounded text-slate-400 hover:text-white"
            aria-label="Close instructions"
          >
            <X className="w-4 h-4" />
          </button>
          <h2 className="text-xs font-metadata font-bold uppercase tracking-wider text-electric-blue mb-2">
            Role & access instructions
          </h2>
          <ul className="text-xs text-slate-300 font-body space-y-1.5 leading-relaxed pr-6">
            <li><span className="text-white font-semibold">No role</span> → no portal access.</li>
            <li><span className="text-white font-semibold">One person</span> → one club role (President / VP / Secretary / DRS / Admin…). ZRR may also be assigned alongside.</li>
            <li><span className="text-white font-semibold">One club</span> → 1 President, 1 Vice President, multiple Secretaries.</li>
            <li><span className="text-white font-semibold">One zone</span> → many clubs; each club belongs to exactly one zone; max 2 ZRRs per zone.</li>
            <li><span className="text-white font-semibold">DRS / District Admin / Super Admin / PR Team</span> do not need a club — leave Club Affiliation empty.</li>
            <li><span className="text-white font-semibold">Club Officers</span> on the Clubs page come from these Users roles (portal is source of truth).</li>
          </ul>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center p-24 text-electric-blue font-metadata font-bold text-xs uppercase tracking-widest animate-pulse">
          <Loader2 className="w-5 h-5 animate-spin inline mr-2" /> Loading Users...
        </div>
      ) : (
        <AdminDataTable
          title="District Users"
          description="All registered users, admins, and pending accounts."
          data={filteredUsers}
        searchPlaceholder="Search by name, email, or club..."
        onSearch={setSearchTerm}
        onFilterClick={() => setIsFilterOpen(!isFilterOpen)}
        filterContent={filterContent}
        columns={[
          {
            header: "User",
            cell: (user) => (
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                  <UserCircle className="w-6 h-6 text-slate-500" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-bold text-white leading-snug truncate">{user.name}</span>
                  <div className="flex items-center gap-1 text-[10px] text-slate-500 font-metadata truncate mt-0.5">
                    <Mail className="w-3 h-3" />
                    {user.email}
                  </div>
                </div>
              </div>
            )
          },
          {
            header: "Club Affiliation",
            accessorKey: "clubName",
            className: "text-slate-300 font-body text-xs",
            cell: (user: any) => (
              <div className="flex flex-col">
                <span>{user.clubName}</span>
                {user.homeClubZone && (
                  <span className="text-[10px] text-slate-500 font-metadata">Home zone: {user.homeClubZone}</span>
                )}
              </div>
            )
          },
          {
            header: "Role",
            cell: (user) => {
              const rows = user.roles?.length
                ? user.roles
                : user.role && user.role !== "No role"
                  ? [{ role: user.role, zone: user.zone, clubId: user.clubId }]
                  : [];
              if (!rows.length) {
                return (
                  <span className="inline-flex items-center px-2 py-1 rounded text-[10px] font-bold tracking-wider uppercase border bg-slate-800/60 text-slate-500 border-slate-700">
                    No role
                  </span>
                );
              }
              return (
                <div className="flex flex-col gap-1">
                  {rows.map((r, idx) => {
                    const isAdmin = r.role.includes("Admin");
                    const roleClub = r.clubId
                      ? clubs.find((c) => c.id === r.clubId)?.name
                      : null;
                    const showClub =
                      roleClub &&
                      roleClub !== user.clubName;
                    return (
                      <span
                        key={`${r.role}-${r.clubId || ""}-${idx}`}
                        className={cn(
                          "inline-flex items-center px-2 py-1 rounded text-[10px] font-bold tracking-wider uppercase border",
                          isAdmin
                            ? "bg-electric-blue/10 text-electric-blue border-electric-blue/20"
                            : "bg-slate-800 text-slate-300 border-slate-700"
                        )}
                        title={roleClub || user.clubName || undefined}
                      >
                        {isAdmin && <Shield className="w-3 h-3 mr-1" />}
                        {r.role}
                        {r.role === "ZRR" && r.zone ? ` · ${r.zone}` : ""}
                        {showClub ? ` @ ${roleClub}` : ""}
                      </span>
                    );
                  })}
                </div>
              );
            }
          },
          {
            header: "Status",
            cell: (user) => (
              <span className={cn(
                "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border",
                user.status === 'Active' ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" : 
                user.status === 'Pending' ? "bg-amber-500/10 text-amber-400 border-amber-500/20" : 
                "bg-rose-500/10 text-rose-400 border-rose-500/20"
              )}>
                <span className={cn("w-1.5 h-1.5 rounded-full", 
                  user.status === 'Active' ? "bg-emerald-400 animate-pulse" : 
                  user.status === 'Pending' ? "bg-amber-400" : "bg-rose-400"
                )} />
                {user.status}
              </span>
            )
          },
          {
            header: "Actions",
            cell: (user) => (
              <div className="flex items-center justify-end gap-2">
                <button 
                  onClick={() => setSelectedUser(user)}
                  className="p-1.5 rounded bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-blue-400 transition-colors"
                  title="View Details"
                >
                  <Eye className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => {
                    const currentRole = normalizeEditRole(user.role);
                    setEditForm({
                      first_name: user.name.split(' ')[0] || '',
                      last_name: user.name.split(' ').slice(1).join(' ') || '',
                      phone: user.phone || '',
                      club_id: user.clubId || '',
                      role: currentRole,
                      zone: user.zone || ''
                    });
                    setEditingUser(user);
                  }}
                  className="p-1.5 rounded bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-emerald-400 transition-colors"
                  title="Edit User"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleRelink(user)}
                  disabled={relinkingId === user.id}
                  className="p-1.5 rounded bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-electric-blue transition-colors disabled:opacity-50"
                  title="Resend invite / Relink login"
                >
                  {relinkingId === user.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RefreshCw className="w-4 h-4" />
                  )}
                </button>
                <button 
                  onClick={() => handleDelete(user)}
                  className="p-1.5 rounded bg-slate-800/50 hover:bg-slate-700 text-slate-400 hover:text-rose-400 transition-colors"
                  title="Delete User"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )
          }
        ]}
      />
      )}

      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-navy-dark/90 border border-slate-800/80 p-6 rounded-2xl max-w-md w-full shadow-2xl flex flex-col gap-4 animate-scale-in">
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
              <h3 className="font-headline text-lg font-bold text-white flex items-center gap-2">
                <Shield className="w-5 h-5 text-electric-blue" />
                Invite New User
              </h3>
              <button 
                onClick={() => setIsInviteModalOpen(false)}
                className="text-slate-400 hover:text-white transition-colors text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleInviteSubmit} className="flex flex-col gap-4 text-sm font-body">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Full Name</label>
                <input 
                  type="text" 
                  placeholder="e.g. John Doe"
                  required
                  value={inviteForm.name}
                  onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Email Address</label>
                <input 
                  type="email" 
                  placeholder="e.g. john@example.com"
                  required
                  value={inviteForm.email}
                  onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Phone Number</label>
                <input 
                  type="tel" 
                  placeholder="e.g. +91 9876543210"
                  value={inviteForm.phone}
                  onChange={(e) => setInviteForm({ ...inviteForm, phone: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Club Affiliation</label>
                <select
                  value={inviteForm.clubId}
                  onChange={(e) => setInviteForm({ ...inviteForm, clubId: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer"
                >
                  <option value="" className="bg-navy-deep text-slate-400">Select a club...</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id} className="bg-navy-deep text-white">
                      {c.name}{c.zone ? ` · ${c.zone}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Role / Position</label>
                <select
                  required
                  value={inviteForm.role}
                  onChange={(e) => setInviteForm({ ...inviteForm, role: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer font-bold"
                >
                  <option value="President" className="bg-navy-deep text-white">President</option>
                  <option value="Vice President" className="bg-navy-deep text-white">Vice President</option>
                  <option value="Secretary" className="bg-navy-deep text-white">Secretary</option>
                  <option value="ZRR" className="bg-navy-deep text-white">ZRR</option>
                  <option value="PR Team" className="bg-navy-deep text-white">PR Team</option>
                  <option value="DRS" className="bg-navy-deep text-white">DRS</option>
                  <option value="District Admin" className="bg-navy-deep text-white">District Admin</option>
                  <option value="Super Admin" className="bg-navy-deep text-white">Super Admin</option>
                </select>
              </div>

              {inviteForm.role === "ZRR" && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">ZRR Zone</label>
                  <select
                    required
                    value={inviteForm.zone}
                    onChange={(e) => setInviteForm({ ...inviteForm, zone: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer font-bold"
                  >
                    <option value="" className="bg-navy-deep text-slate-400">Select a zone...</option>
                    {DISTRICT_ZONES.map((zone) => (
                      <option key={zone} value={zone} className="bg-navy-deep text-white">{zone}</option>
                    ))}
                  </select>
                </div>
              )}

              <button 
                type="submit"
                disabled={inviting}
                className="w-full py-2.5 rounded-lg bg-electric-blue hover:bg-ocean-glow text-navy-deep font-bold transition-all mt-2 active:scale-95 disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
              >
                {inviting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sending Invite...
                  </>
                ) : (
                  "Send Invitation Email"
                )}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-navy-dark/90 border border-rose-500/30 p-6 rounded-2xl max-w-sm w-full shadow-2xl flex flex-col gap-4 animate-scale-in text-center">
            <div className="w-12 h-12 rounded-full bg-rose-500/10 flex items-center justify-center mx-auto mb-2">
              <Trash2 className="w-6 h-6 text-rose-500" />
            </div>
            <h3 className="font-headline text-xl font-bold text-white">Delete User?</h3>
            <p className="text-sm text-slate-300 font-body">
              Soft-remove <span className="font-bold text-white">{userToDelete.name}</span>? They will lose portal access, but you can invite them again later with the same email.
            </p>
            <div className="flex items-center gap-3 mt-4">
              <button 
                onClick={() => setUserToDelete(null)}
                className="flex-1 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold transition-all"
              >
                Cancel
              </button>
              <button 
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="flex-1 py-2.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white font-bold transition-all flex items-center justify-center gap-2"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Yes, Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* View User Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-navy-dark/90 border border-slate-800/80 p-6 rounded-2xl max-w-md w-full shadow-2xl flex flex-col gap-5 animate-scale-in">
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
              <h3 className="font-headline text-lg font-bold text-white flex items-center gap-2">
                <UserCircle className="w-5 h-5 text-electric-blue" />
                User Details
              </h3>
              <button 
                onClick={() => setSelectedUser(null)}
                className="text-slate-400 hover:text-white transition-colors text-sm font-bold"
              >
                ✕
              </button>
            </div>
            
            <div className="flex flex-col gap-4 text-sm font-body">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Name</span>
                  <span className="text-white font-bold">{selectedUser.name}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Email</span>
                  <span className="text-white">{selectedUser.email}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Phone</span>
                  <span className="text-white">{selectedUser.phone || 'N/A'}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Status</span>
                  <span className="text-white">{selectedUser.status}</span>
                </div>
                <div className="flex flex-col gap-1 col-span-2">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Role</span>
                  <span className="text-white">{selectedUser.role}{selectedUser.role === "ZRR" && selectedUser.zone ? ` · ${selectedUser.zone}` : ""}</span>
                </div>
                <div className="flex flex-col gap-1 col-span-2">
                  <span className="text-[10px] text-slate-500 font-metadata uppercase tracking-wider font-bold">Club Affiliation</span>
                  <span className="text-white">{selectedUser.clubName}</span>
                </div>
              </div>
            </div>
            
            <div className="mt-2 pt-4 border-t border-slate-800/60">
              <button 
                onClick={() => setSelectedUser(null)}
                className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-deep/80 backdrop-blur-md p-4 animate-fade-in">
          <div className="bg-navy-dark/90 border border-slate-800/80 p-6 rounded-2xl max-w-md w-full shadow-2xl flex flex-col gap-4 animate-scale-in">
            <div className="flex items-center justify-between border-b border-slate-800/60 pb-3">
              <h3 className="font-headline text-lg font-bold text-white flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-emerald-400" />
                Edit User
              </h3>
              <button 
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-white transition-colors text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="flex flex-col gap-4 text-sm font-body">
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">First Name</label>
                  <input 
                    type="text" 
                    required
                    value={editForm.first_name}
                    onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Last Name</label>
                  <input 
                    type="text" 
                    value={editForm.last_name}
                    onChange={(e) => setEditForm({ ...editForm, last_name: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Phone Number</label>
                <input 
                  type="tel" 
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Club Affiliation</label>
                <select
                  value={editForm.club_id}
                  onChange={(e) => setEditForm({ ...editForm, club_id: e.target.value })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer"
                >
                  <option value="" className="bg-navy-deep text-slate-400">Select a club...</option>
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id} className="bg-navy-deep text-white">
                      {c.name}{c.zone ? ` · ${c.zone}` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">Role / Position</label>
                {editingUser?.roles && editingUser.roles.filter((r) => r.role.toLowerCase() !== "zrr").length > 1 && (
                  <p className="text-[10px] text-amber-300/90 mb-1">
                    Rule: one club role per person (ZRR may also stay). Extra club roles:
                    {" "}
                    {editingUser.roles.map((r) => r.role).join(", ")}. Saving replaces the club role you pick below.
                  </p>
                )}
                <select
                  required
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value, zone: e.target.value.toLowerCase() === "zrr" ? editForm.zone : "" })}
                  className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer font-bold"
                >
                  <option value="" className="bg-navy-deep text-slate-400">No role — select one…</option>
                  <option value="President" className="bg-navy-deep text-white">President</option>
                  <option value="Vice President" className="bg-navy-deep text-white">Vice President</option>
                  <option value="Secretary" className="bg-navy-deep text-white">Secretary</option>
                  <option value="ZRR" className="bg-navy-deep text-white">ZRR</option>
                  <option value="PR Team" className="bg-navy-deep text-white">PR Team</option>
                  <option value="DRS" className="bg-navy-deep text-white">DRS</option>
                  <option value="District Admin" className="bg-navy-deep text-white">District Admin</option>
                  <option value="Super Admin" className="bg-navy-deep text-white">Super Admin</option>
                </select>
              </div>

              {editForm.role.toLowerCase() === "zrr" && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-slate-400 font-metadata uppercase tracking-wider font-bold">ZRR zone (from member_roles)</label>
                  <p className="text-[10px] text-slate-500">
                    Home club zone in the clubs table: {editingUser?.homeClubZone || "Unassigned"}. ZRR access uses this assigned zone, not the home club.
                  </p>
                  <select
                    required
                    value={editForm.zone}
                    onChange={(e) => setEditForm({ ...editForm, zone: e.target.value })}
                    className="px-3 py-2 rounded-lg bg-navy-deep border border-slate-700/60 text-white focus:outline-none focus:border-electric-blue/50 font-body appearance-none cursor-pointer"
                  >
                    <option value="" className="bg-navy-deep text-slate-400">Select a zone...</option>
                    {DISTRICT_ZONES.map((zone) => (
                      <option key={zone} value={zone} className="bg-navy-deep text-white">{zone}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center gap-3 mt-2">
                <button 
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="flex-1 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold transition-all"
                >
                  Cancel
                </button>
                <button 
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold transition-all active:scale-95 disabled:opacity-50 disabled:active:scale-100 flex items-center justify-center gap-2"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
