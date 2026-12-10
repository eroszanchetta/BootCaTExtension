import { beginWorkspaceNavigation, queueWorkspaceReveal } from './ui-effects.js';

// Keep each tutorial's content and milestones separate from the floating guide.
const tutorials = {
  firstCorpus: {
    completion: 'Your corpus ZIP has been sent to your browser’s downloads.',
    steps: [
      {
        title: 'Choose seeds and generate tuples',
        section: 'seeds-section',
        target: 'seeds-label',
        instructions: 'Enter seeds (words or phrases about your topic), one per line. Try these:\n\nsepal\nstamen\ngynoecium\nfloral whorl\ncorolla\n\nIt’s fine to keep the defaults of 3 seeds per tuple and 10 tuples. Select Generate tuples.',
        milestone: 'tuples',
      },
      {
        title: 'Create search queries',
        section: 'seeds-section',
        target: 'tuples-label',
        instructions: 'A tuple is a combination of seeds. It’s fine to leave the tuples as they are. Select Create search queries to turn them into searches.',
        milestone: 'queries',
      },
      {
        title: 'Try one search',
        section: 'search-section',
        target: 'search-section',
        instructions: 'If you wish, you can choose a different search engine, it’s fine to leave the default. Open one query to try it. When the results load in the new tab, come back to BootCaT and click Collect results and close.',
        icon: 'icons/collect_search_results.svg',
        milestone: 'trial',
      },
      {
        title: 'Run missing queries and collect results',
        section: 'search-section',
        instructions: 'Select Run missing queries. Once the search tabs have loaded, select Collect results and close search tabs. Next time you can use Run all queries from the start.',
        milestone: 'batch',
        continueMilestone: 'urls',
        continueLabel: 'Continue with collected URLs',
      },
      {
        title: 'Build your corpus',
        section: 'review-section',
        target: 'build-actions',
        instructions: 'Select Build Corpus to download the sources and extract their text. Wait for the build to finish.',
        milestone: 'text',
      },
      {
        title: 'Review the extracted text',
        section: 'review-section',
        target: 'corpus-item-filters',
        instructions: 'Click on a document, check the text, then close the preview. Optional: click on the “Status” filter and select “Needs attention” if you want to see all items that need recovery. It’s fine to skip this step for now.',
        milestone: 'review',
        continueMilestone: 'text',
        continueLabel: 'Skip review',
      },
      {
        title: 'Export your corpus',
        section: 'project-section',
        target: 'project-export-actions',
        instructions: 'Select Export Corpus and check your browser’s downloads for the ZIP. Use Save Project if you also want a .bootcat file you can reopen later.',
        milestone: 'exported',
      },
    ],
  },
};

export function initTutorialUI({ root, isReady, getProgress, openSection, tutorial = 'firstCorpus' }) {
  const { steps, completion } = tutorials[tutorial];
  const el = (id) => root.getElementById(id);
  const launch = el('open-tutorial'), panel = el('corpus-tutorial');
  const title = el('tutorial-heading'), instructions = el('tutorial-instructions'), icon = el('tutorial-instruction-icon');
  const back = el('tutorial-back'), resume = el('tutorial-resume'), proceed = el('tutorial-continue');
  let step = -1, displayed = -1;

  function reveal() {
    const current = steps[displayed];
    if (!current) return;
    openSection(current.section);
    if (current.target) queueWorkspaceReveal(() => !panel.hidden && el(current.target), { root });
  }

  function render() {
    const current = steps[displayed];
    const complete = !current;
    title.textContent = complete ? 'Tutorial complete' : `${displayed + 1} of ${steps.length} · ${current.title}`;
    instructions.textContent = complete ? completion : current.instructions;
    icon.hidden = !current?.icon;
    if (current?.icon) icon.src = current.icon;
    back.disabled = displayed === 0;
    resume.hidden = displayed === step;
    proceed.hidden = displayed !== step || !current?.continueMilestone;
    if (!proceed.hidden) {
      proceed.textContent = current.continueLabel;
      proceed.disabled = !getProgress()[current.continueMilestone];
    }
    el('tutorial-exit').textContent = complete ? 'Finish tutorial' : 'Exit tutorial';
  }

  function refresh() {
    const ready = isReady();
    launch.disabled = !ready;
    if (step < 0) return;
    if (!ready) { close(false); return; }
    if (step === steps.length) return;
    const progress = getProgress(), previous = step;
    while (step < steps.length && progress[steps[step].milestone]) step++;
    if (step === previous) {
      if (!proceed.hidden) proceed.disabled = !progress[steps[step].continueMilestone];
      return;
    }
    if (displayed === previous) {
      displayed = step;
      render();
      if (!panel.hidden) reveal();
    } else {
      resume.hidden = false;
    }
  }

  function setVisible(visible) {
    panel.hidden = !visible;
    launch.setAttribute('aria-expanded', String(visible));
  }

  function close(focus = true) {
    step = displayed = -1;
    setVisible(false);
    beginWorkspaceNavigation(root);
    if (focus) launch.focus({ preventScroll: true });
  }

  launch.addEventListener('click', () => {
    if (!isReady()) return;
    if (!panel.hidden && step >= 0) {
      setVisible(false);
      return;
    }
    if (step < 0) step = displayed = 0;
    refresh();
    render();
    setVisible(true);
    reveal();
    title.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => {
    if (displayed <= 0) return;
    displayed--;
    render();
    reveal();
  });
  resume.addEventListener('click', () => {
    displayed = step;
    render();
    reveal();
  });
  proceed.addEventListener('click', () => {
    const milestone = steps[step]?.continueMilestone;
    if (displayed !== step || !milestone || !getProgress()[milestone]) return;
    displayed = ++step;
    render();
    refresh();
    reveal();
  });
  el('tutorial-exit').addEventListener('click', () => close());
  return { refresh };
}
