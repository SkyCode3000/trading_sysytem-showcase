import type { UserAccessResponse } from '../../../lib/apiTypes'

export function userPrimaryLabel(user: UserAccessResponse) {
  return user.display_name || user.login_name || user.email || 'User'
}

export function userSecondaryLabel(user: UserAccessResponse) {
  if (user.login_name && user.email) return `${user.login_name} / ${user.email}`
  return user.login_name || user.email || 'No email'
}
