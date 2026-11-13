import { useRef, useState } from 'react'
import type { ChangeEvent, ReactNode } from 'react'
import {
  ChevronDown,
  Download,
  FilePlus,
  FolderOpen,
  ImageDown,
  Menu,
  Pencil,
  Plus,
  Redo2,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import { useStore } from 'zustand'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ExportDialog } from '@/features/export/ExportDialog'
import { useExportStore } from '@/features/export/exportStore'
import { downloadTextFile } from '@/lib/download'
import { parseProjectText, projectFileName, serializeProject } from '@/model'
import type { Project } from '@/model'
import { useProjectStore } from '@/store/projectStore'
import { ImportErrorDialog } from './ImportErrorDialog'
import { ProjectNameField } from './ProjectNameField'
import { ProjectsDialog } from './ProjectsDialog'
import { SaveStatus } from './SaveStatus'
import { DeleteSceneDialog, RenameSceneDialog } from './SceneDialogs'
import { HelpButton } from '@/features/help/HelpDialog'
import { PresentationButton } from '@/features/presentation/PresentationPanel'
import { ThemeToggle } from './ThemeToggle'

const headerButton =
  'size-8 pointer-coarse:size-11 text-primary-foreground hover:bg-black/20 hover:text-primary-foreground aria-expanded:bg-black/20 aria-expanded:text-primary-foreground focus-visible:border-transparent focus-visible:ring-primary-foreground/60'
const headerTextButton =
  'h-8 pointer-coarse:h-11 gap-1.5 px-3 font-heading text-base tracking-wide uppercase text-primary-foreground hover:bg-black/20 hover:text-primary-foreground aria-expanded:bg-black/20 aria-expanded:text-primary-foreground focus-visible:border-transparent focus-visible:ring-primary-foreground/60'
const sheetButton = 'h-11 w-full justify-start gap-2 px-3 text-base'

interface SceneRef {
  id: string
  name: string
}

function HistoryButtons() {
  const canUndo = useStore(useProjectStore.temporal, (s) => s.pastStates.length > 0)
  const canRedo = useStore(useProjectStore.temporal, (s) => s.futureStates.length > 0)
  return (
    <div className="flex">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cofnij"
            disabled={!canUndo}
            className={headerButton}
            onClick={() => useProjectStore.temporal.getState().undo()}
          >
            <Undo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Cofnij (Ctrl+Z)</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Ponów"
            disabled={!canRedo}
            className={headerButton}
            onClick={() => useProjectStore.temporal.getState().redo()}
          >
            <Redo2 />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Ponów (Ctrl+Shift+Z)</TooltipContent>
      </Tooltip>
    </div>
  )
}

interface ProjectHeaderBarProps {
  project: Project
}

function ProjectHeaderBar({ project }: ProjectHeaderBarProps) {
  const saveState = useProjectStore((s) => s.saveState)
  const { renameProject, addScene, setActiveScene, renameScene, deleteScene, newProject } =
    useProjectStore.getState()

  const fileInput = useRef<HTMLInputElement>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [projectsOpen, setProjectsOpen] = useState(false)
  const [importErrors, setImportErrors] = useState<string[] | null>(null)
  const [renamingScene, setRenamingScene] = useState<SceneRef | null>(null)
  const [deletingScene, setDeletingScene] = useState<SceneRef | null>(null)

  const activeScene = project.scenes.find((s) => s.id === project.activeSceneId) ?? project.scenes[0]
  const onlyOneScene = project.scenes.length <= 1

  const exportProject = (): void => {
    const current = useProjectStore.getState().project
    if (!current) return
    downloadTextFile(serializeProject(current), projectFileName(current))
  }

  const pickFile = (): void => fileInput.current?.click()

  const onFileChosen = async (event: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const input = event.currentTarget
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const result = parseProjectText(await file.text())
      if (!result.ok) {
        setImportErrors(result.errors)
        return
      }
      const copy = await useProjectStore.getState().importProject(result.project)
      toast(`Zaimportowano projekt „${copy.name}” jako nową kopię.`)
    } catch (error) {
      setImportErrors([error instanceof Error ? error.message : String(error)])
    }
  }

  /** Runs an action from the mobile sheet after closing it. */
  const runFromSheet = (action: () => void): void => {
    setSheetOpen(false)
    action()
  }

  const startRenameScene = () => setRenamingScene({ id: activeScene.id, name: activeScene.name })
  const startDeleteScene = () => setDeletingScene({ id: activeScene.id, name: activeScene.name })

  return (
    <>
      {/* desktop: project and scene controls inline */}
      <div className="hidden min-w-0 flex-1 items-center gap-2 md:flex">
        <ProjectNameField
          name={project.name}
          onCommit={renameProject}
          className="max-w-[16rem] min-w-0 shrink"
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label={`Scena: ${activeScene.name}`} className={headerTextButton}>
              <span className="max-w-40 truncate">{activeScene.name}</span>
              <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64">
            <DropdownMenuRadioGroup value={activeScene.id} onValueChange={setActiveScene}>
              {project.scenes.map((scene) => (
                <DropdownMenuRadioItem key={scene.id} value={scene.id}>
                  <span className="truncate">{scene.name}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => addScene()}>
              <Plus /> Nowa scena
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={startRenameScene}>
              <Pencil /> Zmień nazwę sceny…
            </DropdownMenuItem>
            <DropdownMenuItem disabled={onlyOneScene} onSelect={startDeleteScene}>
              <Trash2 /> Usuń scenę…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <SaveStatus state={saveState} className="text-primary-foreground/90" />
      </div>

      <div className="ml-auto flex items-center gap-1 md:ml-0">
        <HistoryButtons />
        <div className="hidden md:block">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className={headerTextButton}>
                Projekt
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onSelect={() => void newProject()}>
                <FilePlus /> Nowy projekt
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setProjectsOpen(true)}>
                <FolderOpen /> Projekty…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={pickFile}>
                <Upload /> Importuj z pliku…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportProject}>
                <Download /> Eksportuj do pliku
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => useExportStore.getState().openDialog()}>
                <ImageDown /> Eksport graficzny…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Menu projektu"
          className={`${headerButton} md:hidden`}
          onClick={() => setSheetOpen(true)}
        >
          <Menu />
        </Button>
        <PresentationButton />
        <HelpButton className={headerButton} />
        <ThemeToggle />
      </div>

      {/* mobile: everything in a sheet */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-[min(22rem,100vw)] overflow-y-auto p-0 sm:max-w-sm">
          <SheetHeader className="bg-primary text-primary-foreground">
            <SheetTitle className="font-heading text-xl tracking-wide text-primary-foreground uppercase">
              Menu
            </SheetTitle>
            <SheetDescription className="sr-only">Projekt i sceny</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-5 px-4 pb-6">
            <Section title="Projekt">
              <ProjectNameField name={project.name} onCommit={renameProject} tone="panel" className="w-full" />
              <SaveStatus state={saveState} className="px-0" />
            </Section>
            <Section title="Scena">
              <ul className="flex flex-col gap-1">
                {project.scenes.map((scene) => (
                  <li key={scene.id}>
                    <Button
                      variant={scene.id === activeScene.id ? 'default' : 'outline'}
                      aria-pressed={scene.id === activeScene.id}
                      className={sheetButton}
                      onClick={() => runFromSheet(() => setActiveScene(scene.id))}
                    >
                      <span className="truncate">{scene.name}</span>
                    </Button>
                  </li>
                ))}
              </ul>
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(() => addScene())}>
                <Plus /> Nowa scena
              </Button>
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(startRenameScene)}>
                <Pencil /> Zmień nazwę sceny…
              </Button>
              <Button
                variant="outline"
                className={sheetButton}
                disabled={onlyOneScene}
                onClick={() => runFromSheet(startDeleteScene)}
              >
                <Trash2 /> Usuń scenę…
              </Button>
            </Section>
            <Section title="Plik">
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(() => void newProject())}>
                <FilePlus /> Nowy projekt
              </Button>
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(() => setProjectsOpen(true))}>
                <FolderOpen /> Projekty…
              </Button>
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(() => pickFile())}>
                <Upload /> Importuj z pliku…
              </Button>
              <Button variant="outline" className={sheetButton} onClick={() => runFromSheet(exportProject)}>
                <Download /> Eksportuj do pliku
              </Button>
              <Button
                variant="outline"
                className={sheetButton}
                onClick={() => runFromSheet(() => useExportStore.getState().openDialog())}
              >
                <ImageDown /> Eksport graficzny…
              </Button>
            </Section>
          </div>
        </SheetContent>
      </Sheet>

      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        className="hidden"
        tabIndex={-1}
        aria-hidden
        data-testid="import-input"
        onChange={(e) => void onFileChosen(e)}
      />
      <ProjectsDialog open={projectsOpen} onOpenChange={setProjectsOpen} />
      <ExportDialog />
      <ImportErrorDialog errors={importErrors} onClose={() => setImportErrors(null)} />
      <RenameSceneDialog
        scene={renamingScene}
        onRename={renameScene}
        onClose={() => setRenamingScene(null)}
      />
      <DeleteSceneDialog
        scene={deletingScene}
        onDelete={(id) => {
          deleteScene(id)
          setDeletingScene(null)
        }}
        onClose={() => setDeletingScene(null)}
      />
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="border-b pb-1 font-heading text-sm tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  )
}

export function AppHeader() {
  const project = useProjectStore((s) => s.project)
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 bg-primary px-4 text-primary-foreground md:h-12">
      <span className="font-heading text-2xl font-bold tracking-wide uppercase">Netrunner</span>
      {project ? <ProjectHeaderBar key={project.id} project={project} /> : <div className="ml-auto flex items-center gap-1"><HelpButton className={headerButton} /><ThemeToggle /></div>}
    </header>
  )
}
