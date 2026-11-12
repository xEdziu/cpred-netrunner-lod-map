import type { Project } from './schema/project'

export function serializeProject(project: Project): string {
  return JSON.stringify(project, null, 2)
}

/** File name for a project export: slug of the name + `.cpred.json`. */
export function projectFileName(project: Pick<Project, 'name'>): string {
  const slug = project.name
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '')
  return `${slug || 'projekt'}.cpred.json`
}
