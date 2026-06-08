import type { Dispatch, SetStateAction } from 'react'
import { api } from '../../../lib/api'
import type { InviteResponse, RoleDefinition, UserAccessResponse } from '../../../lib/apiTypes'
import type { InviteDraft, IssuedSecurityToken, RoleDraft, UserDraft } from './types'
import {
  inviteTokenInfo,
  parseInviteExpiry,
  parseRoleRank,
  tokenInfo,
  upsertRole,
  upsertUser,
  userLabel,
} from './adminWorkspaceControllerModel'

type AsyncRefresh = () => Promise<void>
type UserModalMode = 'create' | 'edit' | null
type RoleModalMode = 'create' | 'edit' | null

type AdminWorkspaceMutationArgs = {
  inviteDraft: InviteDraft
  loadAudit: AsyncRefresh
  loadInvites: AsyncRefresh
  loadUserSecurity: AsyncRefresh
  loadUsersAndRoles: AsyncRefresh
  roleDraft: RoleDraft
  roleModalMode: RoleModalMode
  selectedRole: RoleDefinition | null
  selectedUser: UserAccessResponse | null
  setError: Dispatch<SetStateAction<string | null>>
  setFeedback: Dispatch<SetStateAction<string | null>>
  setInviteModalOpen: Dispatch<SetStateAction<boolean>>
  setInvites: Dispatch<SetStateAction<InviteResponse[]>>
  setIssuedToken: Dispatch<SetStateAction<IssuedSecurityToken | null>>
  setRoleModalMode: Dispatch<SetStateAction<RoleModalMode>>
  setRoles: Dispatch<SetStateAction<RoleDefinition[]>>
  setSaving: Dispatch<SetStateAction<boolean>>
  setSelectedRoleName: Dispatch<SetStateAction<string | null>>
  setSelectedUserId: Dispatch<SetStateAction<string | null>>
  setUserModalMode: Dispatch<SetStateAction<UserModalMode>>
  setUsers: Dispatch<SetStateAction<UserAccessResponse[]>>
  userDraft: UserDraft
  userModalMode: UserModalMode
  viewerId?: string
}

export function useAdminWorkspaceMutations({
  inviteDraft,
  loadAudit,
  loadInvites,
  loadUserSecurity,
  loadUsersAndRoles,
  roleDraft,
  roleModalMode,
  selectedRole,
  selectedUser,
  setError,
  setFeedback,
  setInviteModalOpen,
  setInvites,
  setIssuedToken,
  setRoleModalMode,
  setRoles,
  setSaving,
  setSelectedRoleName,
  setSelectedUserId,
  setUserModalMode,
  setUsers,
  userDraft,
  userModalMode,
  viewerId,
}: AdminWorkspaceMutationArgs) {
  const runSavingMutation = async (fallbackMessage: string, action: AsyncRefresh) => {
    setSaving(true)
    setError(null)
    setFeedback(null)
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackMessage)
    } finally {
      setSaving(false)
    }
  }

  const saveUserDraft = async () => {
    await runSavingMutation('Failed to save user', async () => {
      const saved =
        userModalMode === 'create'
          ? await api.createUser({
              display_name: userDraft.displayName || null,
              email: userDraft.email.trim() || null,
              login_name: userDraft.loginName,
              password: userDraft.password,
              roles: userDraft.roles,
              status: userDraft.status,
            })
          : selectedUser
            ? await api.updateUser(selectedUser.id, {
                display_name: userDraft.displayName || null,
                email: userDraft.email.trim() || null,
                login_name: userDraft.loginName,
                ...(userDraft.password.trim() ? { password: userDraft.password } : {}),
                roles: userDraft.roles,
                status: userDraft.status,
              })
            : null

      if (saved) {
        setUsers((current) => upsertUser(current, saved))
        setSelectedUserId(saved.id)
        setFeedback(userModalMode === 'create' ? 'User created' : 'User updated')
      }
      setUserModalMode(null)
      await loadAudit()
    })
  }

  const disableSelectedUser = async () => {
    if (!selectedUser) return
    if (selectedUser.id === viewerId) {
      setError('You cannot disable your own account.')
      return
    }
    const ok = window.confirm(`Disable ${userLabel(selectedUser)}? The user will lose access immediately.`)
    if (!ok) return
    await runSavingMutation('Failed to disable user', async () => {
      const updated = await api.deleteUser(selectedUser.id)
      setUsers((current) => upsertUser(current, updated))
      setFeedback('User disabled')
      await loadAudit()
    })
  }

  const saveRoleDraft = async () => {
    await runSavingMutation('Failed to save role', async () => {
      const rank = parseRoleRank(roleDraft.rank)
      const saved =
        roleModalMode === 'create'
          ? await api.createRole({
              description: roleDraft.description,
              display_name: roleDraft.displayName,
              name: roleDraft.name,
              permissions: roleDraft.permissions,
              rank,
            })
          : selectedRole
            ? await api.updateRole(selectedRole.name, {
                description: roleDraft.description,
                display_name: roleDraft.displayName,
                permissions: roleDraft.permissions,
                rank,
              })
            : null

      if (saved) {
        setRoles((current) => upsertRole(current, saved))
        setSelectedRoleName(saved.name)
        await loadUsersAndRoles()
        setFeedback(roleModalMode === 'create' ? 'Role created' : 'Role updated')
      }
      setRoleModalMode(null)
      await loadAudit()
    })
  }

  const deleteSelectedRole = async () => {
    if (!selectedRole) return
    const ok = window.confirm(`Delete custom role ${selectedRole.display_name}?`)
    if (!ok) return
    await runSavingMutation('Failed to delete role', async () => {
      await api.deleteRole(selectedRole.name)
      setRoles((current) => current.filter((item) => item.name !== selectedRole.name))
      setSelectedRoleName((current) => (current === selectedRole.name ? null : current))
      setFeedback('Role deleted')
      await loadUsersAndRoles()
      await loadAudit()
    })
  }

  const saveInviteDraft = async () => {
    setIssuedToken(null)
    await runSavingMutation('Failed to create invite', async () => {
      const expiresInDays = parseInviteExpiry(inviteDraft.expiresInDays)
      const invite = await api.createInvite({
        display_name: inviteDraft.displayName.trim() || null,
        email: inviteDraft.email.trim(),
        expires_in_days: expiresInDays,
        roles: inviteDraft.roles,
      })
      setInvites((current) => [invite, ...current.filter((item) => item.id !== invite.id)])
      setIssuedToken(inviteTokenInfo(invite))
      setInviteModalOpen(false)
      setFeedback('Invite created')
      await loadAudit()
    })
  }

  const revokeInvite = async (invite: InviteResponse) => {
    const ok = window.confirm(`Revoke invite for ${invite.email}?`)
    if (!ok) return
    await runSavingMutation('Failed to revoke invite', async () => {
      await api.revokeInvite(invite.id)
      await loadInvites()
      await loadAudit()
      setFeedback('Invite revoked')
    })
  }

  const issuePasswordReset = async () => {
    if (!selectedUser) return
    await runSavingMutation('Failed to issue reset token', async () => {
      const response = await api.createPasswordResetToken(selectedUser.id)
      setIssuedToken(tokenInfo('password_reset', response))
      setFeedback('Password reset token issued')
      await loadAudit()
    })
  }

  const issueEmailVerification = async () => {
    if (!selectedUser) return
    await runSavingMutation('Failed to issue verification token', async () => {
      const response = await api.createEmailVerificationToken(selectedUser.id)
      setIssuedToken(tokenInfo('email_verification', response))
      setFeedback('Email verification token issued')
      await loadAudit()
    })
  }

  const revokeUserSession = async (sessionId: string) => {
    if (!selectedUser) return
    await runSavingMutation('Failed to revoke session', async () => {
      await api.revokeAdminUserSession(selectedUser.id, sessionId)
      await loadUserSecurity()
      await loadAudit()
      setFeedback('Session revoked')
    })
  }

  const revokeUserSessions = async () => {
    if (!selectedUser) return
    const ok = window.confirm(`Log out all active sessions for ${userLabel(selectedUser)}?`)
    if (!ok) return
    await runSavingMutation('Failed to revoke sessions', async () => {
      const response = await api.logoutAdminUserSessions(selectedUser.id)
      await loadUserSecurity()
      await loadAudit()
      setFeedback(`Revoked ${response.revoked} sessions`)
    })
  }

  return {
    deleteSelectedRole,
    disableSelectedUser,
    issueEmailVerification,
    issuePasswordReset,
    revokeInvite,
    revokeUserSession,
    revokeUserSessions,
    saveInviteDraft,
    saveRoleDraft,
    saveUserDraft,
  }
}
