import { describe, expect, it } from 'vitest';
import { runPreflight } from '../../src/jira/preflight';
import { FakeJira } from '../fakes/fake-jira';

describe('preflight', () => {
  it('uses the Task issue type in the current project and lists the required fields it found', async () => {
    const result = await runPreflight(new FakeJira(), '10000');
    expect(result).toEqual({
      ready: true,
      plan: {
        projectId: '10000',
        projectKey: 'KAN',
        projectName: 'AEB Validation',
        issueTypeId: '10002',
        issueTypeName: 'Task',
        labels: true,
        requiredFields: ['Project', 'Issue type', 'Summary', 'Reporter'],
      },
    });
  });

  it('knows an epic by its level where a site has another name for it', async () => {
    const jira = new FakeJira();
    jira.issueTypes = [
      { id: '1', name: 'Epopeya', subtask: false, hierarchyLevel: 1 },
      { id: '2', name: 'Tarea', subtask: false, hierarchyLevel: 0 },
    ];
    expect(await runPreflight(jira, '10000')).toMatchObject({ ready: true, plan: { issueTypeId: '2' } });
  });

  it('falls back to the first standard issue type that is not an epic', async () => {
    const jira = new FakeJira();
    jira.issueTypes = [
      { id: '1', name: 'Epic', subtask: false },
      { id: '2', name: 'Subtask', subtask: true },
      { id: '3', name: 'Story', subtask: false },
    ];
    const result = await runPreflight(jira, '10000');
    expect(result.ready && result.plan.issueTypeName).toBe('Story');
  });

  it('is not ready when a required field has no default and Warrant cannot fill it', async () => {
    const jira = new FakeJira();
    jira.fields = [...jira.fields, { fieldId: 'customfield_10050', name: 'Test bench', required: true, hasDefaultValue: false }];
    const result = await runPreflight(jira, '10000');
    expect(result).toMatchObject({ ready: false, projectKey: 'KAN', blocking: ['Test bench'] });
  });

  it('is not ready when the project has no usable issue type', async () => {
    const jira = new FakeJira();
    jira.issueTypes = [{ id: '2', name: 'Subtask', subtask: true }];
    const result = await runPreflight(jira, '10000');
    expect(result).toMatchObject({ ready: false, projectKey: 'KAN' });
  });

  it('leaves labels out when the create screen has no labels field', async () => {
    const jira = new FakeJira();
    jira.fields = jira.fields.filter((f) => f.fieldId !== 'labels');
    const result = await runPreflight(jira, '10000');
    expect(result.ready && result.plan.labels).toBe(false);
  });
});
