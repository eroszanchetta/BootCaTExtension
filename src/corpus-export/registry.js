import { projectFilename } from '../project-filename.js';
import { makeCorpusZIP } from './zip.js';

export const DEFAULT_CORPUS_EXPORT = 'corpus-zip';
// Only the existing format is shipped. Portable project saving is a separate
// complete-project workflow, not an exporter over the selected corpus view.
export const CORPUS_EXPORTERS = [{ id: DEFAULT_CORPUS_EXPORT, extension: 'zip', mime: 'application/zip',
  filename: project => `Corpus ${projectFilename(project.name)}.zip`, serialize: makeCorpusZIP }];
export function corpusExporter(id = DEFAULT_CORPUS_EXPORT) {
  const exporter = CORPUS_EXPORTERS.find(format => format.id === id);
  if (!exporter) throw new Error('Unknown corpus export format');
  return exporter;
}
export const corpusExportFilename = (project, id) => corpusExporter(id).filename(project);
export const exportCorpus = (view, { format = DEFAULT_CORPUS_EXPORT, ...options } = {}) => corpusExporter(format).serialize(view, options);
