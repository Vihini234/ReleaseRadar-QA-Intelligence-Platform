
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from './prisma.js';
import { classifyFailure, explainFailure } from './analysis.js';

export const router = Router();

// ============================================================
// VALIDATION SCHEMAS
// ============================================================

const idSchema = z.coerce.number().int().positive();

const projectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().max(2000).optional().default('')
});

const ingestSchema = z.object({
  project_id: z.number().int().positive(),
  name: z.string().min(1).max(160),
  source: z.string().default('playwright'),
  environment: z.string().default('local'),
  results: z.array(
    z.object({
      test_name: z.string().min(1).max(240),
      status: z.enum(['passed', 'failed', 'skipped']),
      duration_ms: z.number().nonnegative().default(0),
      error_message: z.string().optional().default('')
    })
  ).min(1)
});

const defectSchema = z.object({
  project_id: z.number().int().positive(),
  title: z.string().min(3).max(180),
  description: z.string().default(''),
  severity: z.enum(['critical', 'high', 'medium', 'low']).default('medium'),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  status: z.enum(['open', 'in-progress', 'resolved', 'closed']).default('open')
});

const releaseSchema = z.object({
  project_id: z.number().int().positive(),
  name: z.string().min(2),
  version: z.string().min(1),
  coverage: z.number().min(0).max(100).default(0),
  regression_done: z.boolean().default(false)
});

const requirementSchema = z.object({
  project_id: z.number().int().positive(),
  key: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3).max(180),
  description: z.string().optional().default(''),
  priority: z.enum(['high', 'medium', 'low']).default('medium'),
  status: z.enum(['draft', 'approved', 'implemented']).default('draft')
});

const testCaseSchema = z.object({
  project_id: z.number().int().positive(),
  requirement_id: z.number().int().positive().optional().nullable(),
  key: z.string().trim().min(2).max(40),
  title: z.string().trim().min(3).max(180),
  description: z.string().optional().default(''),
  type: z.enum(['functional', 'regression', 'smoke', 'api', 'ui']).default('functional'),
  priority: z.enum(['high', 'medium', 'low']).default('medium')
});

// ============================================================
// DTO HELPERS
// ============================================================

const projectDto = (p: any) => ({
  id: p.id,
  name: p.name,
  description: p.description ?? '',
  created_at: p.createdAt,
  test_run_count: p._count?.testRuns ?? 0
});

const runDto = (r: any) => ({
  id: r.id,
  project_id: r.projectId,
  name: r.name,
  source: r.source,
  environment: r.environment,
  status: r.status,
  total: r.total,
  passed: r.passed,
  failed: r.failed,
  skipped: r.skipped,
  created_at: r.createdAt
});

// ============================================================
// HEALTH CHECK
// ============================================================

router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'ReleaseRadar API',
    version: '1.0.0'
  });
});

// ============================================================
// PROJECTS
// ============================================================

// Get all projects
router.get('/projects', async (_req, res, next) => {
  try {
    const projects = await prisma.project.findMany({
      orderBy: { id: 'desc' },
      include: {
        _count: {
          select: { testRuns: true }
        }
      }
    });

    res.json(projects.map(projectDto));
  } catch (e) {
    next(e);
  }
});

// Create project
router.post('/projects', async (req, res, next) => {
  try {
    const parsed = projectSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const project = await prisma.project.create({
      data: parsed.data,
      include: {
        _count: {
          select: { testRuns: true }
        }
      }
    });

    res.status(201).json(projectDto(project));
  } catch (e) {
    next(e);
  }
});

// Get project by ID
router.get('/projects/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const project = await prisma.project.findUnique({
      where: { id },
      include: {
        _count: {
          select: { testRuns: true }
        },
        testRuns: {
          orderBy: { id: 'desc' },
          take: 30
        }
      }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    res.json({
      ...projectDto(project),
      test_runs: project.testRuns.map(runDto)
    });
  } catch (e) {
    next(e);
  }
});

// Update project
router.put('/projects/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const parsed = projectSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const project = await prisma.project.update({
      where: { id },
      data: parsed.data,
      include: {
        _count: {
          select: { testRuns: true }
        }
      }
    });

    res.json(projectDto(project));
  } catch (e) {
    next(e);
  }
});

// Delete project
router.delete('/projects/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    await prisma.project.delete({
      where: { id }
    });

    res.json({
      message: 'Project and related project data deleted',
      id
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// DASHBOARD
// ============================================================

router.get('/dashboard/summary', async (_req, res, next) => {
  try {
    const [
      projects,
      runs,
      aggregate,
      defects,
      openDefects
    ] = await Promise.all([
      prisma.project.count(),
      prisma.testRun.count(),
      prisma.testRun.aggregate({
        _sum: {
          total: true,
          passed: true,
          failed: true,
          skipped: true
        }
      }),
      prisma.defect.count(),
      prisma.defect.count({
        where: {
          status: {
            in: ['open', 'in-progress']
          }
        }
      })
    ]);

    const total = aggregate._sum.total ?? 0;
    const passed = aggregate._sum.passed ?? 0;

    res.json({
      projects,
      test_runs: runs,
      total_tests: total,
      passed,
      failed: aggregate._sum.failed ?? 0,
      skipped: aggregate._sum.skipped ?? 0,
      pass_rate: total
        ? Math.round((passed / total) * 1000) / 10
        : 0,
      defects,
      open_defects: openDefects
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// TEST RUNS
// ============================================================

// Get all test runs
router.get('/test-runs', async (_req, res, next) => {
  try {
    const runs = await prisma.testRun.findMany({
      orderBy: { id: 'desc' },
      take: 100
    });

    res.json(runs.map(runDto));
  } catch (e) {
    next(e);
  }
});

// Import test execution results
router.post('/test-runs/ingest', async (req, res, next) => {
  try {
    const parsed = ingestSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    const passed = data.results.filter(
      x => x.status === 'passed'
    ).length;

    const failed = data.results.filter(
      x => x.status === 'failed'
    ).length;

    const skipped = data.results.filter(
      x => x.status === 'skipped'
    ).length;

    const run = await prisma.testRun.create({
      data: {
        projectId: data.project_id,
        name: data.name,
        source: data.source,
        environment: data.environment,
        total: data.results.length,
        passed,
        failed,
        skipped,
        results: {
          create: data.results.map(x => ({
            testName: x.test_name,
            status: x.status,
            durationMs: x.duration_ms,
            errorMessage: x.error_message,
            failureCategory:
              x.status === 'failed'
                ? classifyFailure(x.error_message)
                : 'not-applicable'
          }))
        }
      }
    });

    res.status(201).json(runDto(run));
  } catch (e) {
    next(e);
  }
});

// Get individual test run and results
router.get('/test-runs/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const run = await prisma.testRun.findUnique({
      where: { id },
      include: { results: true }
    });

    if (!run) {
      return res.status(404).json({
        detail: 'Test run not found'
      });
    }

    res.json({
      run: runDto(run),
      results: run.results.map(x => ({
        id: x.id,
        test_name: x.testName,
        status: x.status,
        duration_ms: x.durationMs,
        error_message: x.errorMessage,
        failure_category: x.failureCategory,
        analysis: explainFailure(x.failureCategory as any)
      }))
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// DEFECTS
// ============================================================

// Get defects
router.get('/defects', async (req, res, next) => {
  try {
    const projectId = req.query.project_id
      ? Number(req.query.project_id)
      : undefined;

    const defects = await prisma.defect.findMany({
      where: projectId ? { projectId } : undefined,
      include: {
        project: {
          select: { name: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(defects);
  } catch (e) {
    next(e);
  }
});

// Create defect
router.post('/defects', async (req, res, next) => {
  try {
    const parsed = defectSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    const count = await prisma.defect.count({
      where: { projectId: data.project_id }
    });

    const defect = await prisma.defect.create({
      data: {
        projectId: data.project_id,
        key: `DEF-${String(count + 1).padStart(4, '0')}`,
        title: data.title,
        description: data.description,
        severity: data.severity,
        priority: data.priority,
        status: data.status
      }
    });

    res.status(201).json(defect);
  } catch (e) {
    next(e);
  }
});

// Update defect status
router.patch('/defects/:id/status', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const status = z.enum([
      'open',
      'in-progress',
      'resolved',
      'closed'
    ]).parse(req.body.status);

    const defect = await prisma.defect.update({
      where: { id },
      data: { status }
    });

    res.json(defect);
  } catch (e) {
    next(e);
  }
});

// Delete defect
router.delete('/defects/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    await prisma.defect.delete({
      where: { id }
    });

    res.json({
      message: 'Defect deleted'
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// REQUIREMENTS
// ============================================================

// Get all requirements
router.get('/requirements', async (_req, res, next) => {
  try {
    const requirements = await prisma.requirement.findMany({
      include: {
        project: {
          select: { name: true }
        },
        _count: {
          select: { testCases: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(requirements);
  } catch (e) {
    next(e);
  }
});

// Create requirement
router.post('/requirements', async (req, res, next) => {
  try {
    const parsed = requirementSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    const requirement = await prisma.requirement.create({
      data: {
        projectId: data.project_id,
        key: data.key,
        title: data.title,
        description: data.description,
        priority: data.priority,
        status: data.status
      }
    });

    res.status(201).json(requirement);
  } catch (e) {
    next(e);
  }
});

// Update requirement
router.put('/requirements/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const parsed = requirementSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const existing = await prisma.requirement.findUnique({
      where: { id }
    });

    if (!existing) {
      return res.status(404).json({
        detail: 'Requirement not found'
      });
    }

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    const updated = await prisma.requirement.update({
      where: { id },
      data: {
        projectId: data.project_id,
        key: data.key,
        title: data.title,
        description: data.description,
        priority: data.priority,
        status: data.status
      }
    });

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

// Delete requirement
router.delete('/requirements/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const existing = await prisma.requirement.findUnique({
      where: { id }
    });

    if (!existing) {
      return res.status(404).json({
        detail: 'Requirement not found'
      });
    }

    await prisma.requirement.delete({
      where: { id }
    });

    res.json({
      message: 'Requirement deleted successfully',
      id
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// TEST CASES
// ============================================================

// Get all test cases
router.get('/test-cases', async (_req, res, next) => {
  try {
    const testCases = await prisma.testCase.findMany({
      include: {
        project: {
          select: { name: true }
        },
        requirement: {
          select: {
            key: true,
            title: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(testCases);
  } catch (e) {
    next(e);
  }
});

// Create test case
router.post('/test-cases', async (req, res, next) => {
  try {
    const parsed = testCaseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    if (data.requirement_id !== null && data.requirement_id !== undefined) {
      const requirement = await prisma.requirement.findFirst({
        where: {
          id: data.requirement_id,
          projectId: data.project_id
        }
      });

      if (!requirement) {
        return res.status(400).json({
          detail: 'Requirement not found in the selected project'
        });
      }
    }

    const testCase = await prisma.testCase.create({
      data: {
        projectId: data.project_id,
        requirementId: data.requirement_id ?? null,
        key: data.key,
        title: data.title,
        description: data.description,
        type: data.type,
        priority: data.priority
      }
    });

    res.status(201).json(testCase);
  } catch (e) {
    next(e);
  }
});

// Update test case
router.put('/test-cases/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);
    const parsed = testCaseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const existing = await prisma.testCase.findUnique({
      where: { id }
    });

    if (!existing) {
      return res.status(404).json({
        detail: 'Test case not found'
      });
    }

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    if (data.requirement_id !== null && data.requirement_id !== undefined) {
      const requirement = await prisma.requirement.findFirst({
        where: {
          id: data.requirement_id,
          projectId: data.project_id
        }
      });

      if (!requirement) {
        return res.status(400).json({
          detail: 'Requirement not found in the selected project'
        });
      }
    }

    const updated = await prisma.testCase.update({
      where: { id },
      data: {
        projectId: data.project_id,
        requirementId: data.requirement_id ?? null,
        key: data.key,
        title: data.title,
        description: data.description,
        type: data.type,
        priority: data.priority
      }
    });

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

// Delete test case
router.delete('/test-cases/:id', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const existing = await prisma.testCase.findUnique({
      where: { id }
    });

    if (!existing) {
      return res.status(404).json({
        detail: 'Test case not found'
      });
    }

    await prisma.testCase.delete({
      where: { id }
    });

    res.json({
      message: 'Test case deleted successfully',
      id
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// RELEASES
// ============================================================

// Get releases
router.get('/releases', async (_req, res, next) => {
  try {
    const releases = await prisma.release.findMany({
      include: {
        project: {
          select: { name: true }
        },
        evaluations: {
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    res.json(releases);
  } catch (e) {
    next(e);
  }
});

// Create release
router.post('/releases', async (req, res, next) => {
  try {
    const parsed = releaseSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        detail: parsed.error.flatten()
      });
    }

    const data = parsed.data;

    const project = await prisma.project.findUnique({
      where: { id: data.project_id }
    });

    if (!project) {
      return res.status(404).json({
        detail: 'Project not found'
      });
    }

    const release = await prisma.release.create({
      data: {
        projectId: data.project_id,
        name: data.name,
        version: data.version,
        coverage: data.coverage,
        regressionDone: data.regression_done
      }
    });

    res.status(201).json(release);
  } catch (e) {
    next(e);
  }
});

// Evaluate release readiness
router.post('/releases/:id/evaluate', async (req, res, next) => {
  try {
    const id = idSchema.parse(req.params.id);

    const release = await prisma.release.findUnique({
      where: { id },
      include: { project: true }
    });

    if (!release) {
      return res.status(404).json({
        detail: 'Release not found'
      });
    }

    const [latestRun, criticalDefects] = await Promise.all([
      prisma.testRun.findFirst({
        where: { projectId: release.projectId },
        orderBy: { createdAt: 'desc' }
      }),
      prisma.defect.count({
        where: {
          projectId: release.projectId,
          severity: 'critical',
          status: {
            in: ['open', 'in-progress']
          }
        }
      })
    ]);

    const pass = latestRun && latestRun.total
      ? (latestRun.passed / latestRun.total) * 100
      : 0;

    const score =
      pass * 0.4 +
      release.coverage * 0.3 +
      (release.regressionDone ? 20 : 0) +
      (criticalDefects === 0 ? 10 : 0);

    const blockers: string[] = [];

    if (!latestRun) {
      blockers.push('No test execution evidence');
    }

    if (latestRun && latestRun.failed > 0) {
      blockers.push(`${latestRun.failed} failed test(s) in latest run`);
    }

    if (criticalDefects > 0) {
      blockers.push(`${criticalDefects} unresolved critical defect(s)`);
    }

    if (!release.regressionDone) {
      blockers.push('Mandatory regression not marked complete');
    }

    const decision = blockers.some(
      x => x.includes('critical') || x.includes('No test')
    )
      ? 'BLOCKED'
      : blockers.length || score < 85
        ? 'REVIEW'
        : 'READY FOR HUMAN APPROVAL';

    const evaluation = await prisma.releaseEvaluation.create({
      data: {
        releaseId: id,
        score: Math.round(score * 10) / 10,
        decision,
        blockers: JSON.stringify(blockers)
      }
    });

    res.json({
      release: release.name,
      version: release.version,
      score: evaluation.score,
      decision,
      blockers,
      note: 'Decision support only. A human release owner must review evidence and approve.'
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// ANALYTICS
// ============================================================

router.get('/analytics/overview', async (_req, res, next) => {
  try {
    const runs = await prisma.testRun.findMany({
      orderBy: { createdAt: 'asc' },
      take: 60
    });

    const byDay = new Map<
      string,
      {
        date: string;
        total: number;
        passed: number;
        failed: number;
      }
    >();

    for (const run of runs) {
      const date = run.createdAt.toISOString().slice(0, 10);

      const value = byDay.get(date) ?? {
        date,
        total: 0,
        passed: 0,
        failed: 0
      };

      value.total += run.total;
      value.passed += run.passed;
      value.failed += run.failed;

      byDay.set(date, value);
    }

    const failureCategories = await prisma.testResult.groupBy({
      by: ['failureCategory'],
      _count: { _all: true },
      where: { status: 'failed' }
    });

    res.json({
      trend: [...byDay.values()],
      failure_categories: failureCategories
    });
  } catch (e) {
    next(e);
  }
});

// ============================================================
// CSV REPORT
// ============================================================

router.get('/reports/summary.csv', async (_req, res, next) => {
  try {
    const [projects, runs, defects] = await Promise.all([
      prisma.project.findMany(),
      prisma.testRun.findMany({
        orderBy: { createdAt: 'desc' }
      }),
      prisma.defect.findMany()
    ]);

    const rows = [
      [
        'type',
        'id',
        'name',
        'status',
        'total',
        'passed',
        'failed',
        'created_at'
      ],

      ...projects.map(project => [
        'project',
        project.id,
        project.name,
        'active',
        '',
        '',
        '',
        project.createdAt.toISOString()
      ]),

      ...runs.map(run => [
        'test-run',
        run.id,
        run.name,
        run.status,
        run.total,
        run.passed,
        run.failed,
        run.createdAt.toISOString()
      ]),

      ...defects.map(defect => [
        'defect',
        defect.id,
        defect.title,
        defect.status,
        '',
        '',
        '',
        defect.createdAt.toISOString()
      ])
    ];

    const csv = rows
      .map(row =>
        row
          .map(value => `"${String(value ?? '').replaceAll('"', '""')}"`)
          .join(',')
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="releaseradar-summary.csv"'
    );

    res.send(csv);
  } catch (e) {
    next(e);
  }
});
