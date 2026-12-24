/**
 * To-Do Focus Board - Google Tasks Bridge (Google Apps Script Web App)
 *
 * Setup (3 minutes):
 * 1. Go to https://script.google.com -> New project -> paste this file as Code.gs
 * 2. Left sidebar "Services (+)" -> add "Tasks API" (identifier: Tasks)
 * 3. Change API_TOKEN below to your own random secret string
 * 4. Click "Deploy" -> "New deployment" -> Type: "Web app"
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App URL and paste it + API_TOKEN into the board's "⚙ 連接" modal.
 */

var API_TOKEN = 'CHANGE_ME_TO_A_RANDOM_SECRET';
var COMPLETED_LOOKBACK_HOURS = 36;

function doGet(e) {
  var params = (e && e.parameter) ? e.parameter : {};
  var callback = params.callback || '';

  if (typeof Tasks === 'undefined') {
    return respond({
      ok: false,
      error: 'Tasks API service is not enabled. In Apps Script editor, click Services (+) on the left and add "Tasks API".'
    }, callback);
  }

  if (API_TOKEN && API_TOKEN !== 'CHANGE_ME_TO_A_RANDOM_SECRET') {
    if (!params.token || params.token !== API_TOKEN) {
      return respond({
        ok: false,
        error: 'Invalid API token.'
      }, callback);
    }
  } else {
    return respond({
      ok: false,
      error: 'Please change API_TOKEN in gas/Code.gs before deploying.'
    }, callback);
  }

  var action = params.action || 'list';

  try {
    if (action === 'list') {
      return respond(handleList(params.listId || 'ALL'), callback);
    }
    if (action === 'complete') {
      return respond(handleSetStatus(params.listId, params.taskId, 'completed'), callback);
    }
    if (action === 'uncomplete') {
      return respond(handleSetStatus(params.listId, params.taskId, 'needsAction'), callback);
    }
    if (action === 'add') {
      return respond(handleAdd(params.listId, params.title, params.notes, params.due), callback);
    }
    return respond({ ok: false, error: 'Unknown action: ' + action }, callback);
  } catch (err) {
    return respond({
      ok: false,
      error: err && err.message ? err.message : String(err)
    }, callback);
  }
}

function handleList(requestedListId) {
  var listsRes = Tasks.Tasklists.list({ maxResults: 50 });
  var rawLists = (listsRes && listsRes.items) ? listsRes.items : [];
  var lists = [];
  var tasks = [];
  var cutoffMs = new Date().getTime() - (COMPLETED_LOOKBACK_HOURS * 3600000);
  var filterAll = (!requestedListId || requestedListId === 'ALL');

  for (var i = 0; i < rawLists.length; i++) {
    var tl = rawLists[i];
    lists.push({
      id: tl.id,
      title: tl.title
    });

    if (!filterAll && tl.id !== requestedListId) {
      continue;
    }

    var pageToken = null;
    do {
      var opts = {
        showCompleted: true,
        showHidden: true,
        maxResults: 100
      };
      if (pageToken) {
        opts.pageToken = pageToken;
      }

      var res = Tasks.Tasks.list(tl.id, opts);
      var items = (res && res.items) ? res.items : [];

      for (var j = 0; j < items.length; j++) {
        var t = items[j];
        if (!t || t.deleted) {
          continue;
        }
        if (t.status === 'completed' && t.completed) {
          var compMs = Date.parse(t.completed);
          if (!isNaN(compMs) && compMs < cutoffMs) {
            continue;
          }
        }
        tasks.push({
          id: t.id,
          listId: tl.id,
          listTitle: tl.title,
          parent: t.parent || '',
          title: t.title || '',
          notes: t.notes || '',
          status: t.status || 'needsAction',
          due: t.due || '',
          completed: t.completed || '',
          position: t.position || ''
        });
      }

      pageToken = (res && res.nextPageToken) ? res.nextPageToken : null;
    } while (pageToken);
  }

  return {
    ok: true,
    lists: lists,
    tasks: tasks,
    serverTime: new Date().toISOString()
  };
}

function handleSetStatus(listId, taskId, status) {
  if (!listId || !taskId) {
    return { ok: false, error: 'Missing listId or taskId.' };
  }
  var patch = {
    status: status,
    completed: status === 'completed' ? new Date().toISOString() : null
  };
  var updated = Tasks.Tasks.patch(patch, listId, taskId);
  return {
    ok: true,
    task: {
      id: updated.id,
      status: updated.status,
      completed: updated.completed || ''
    }
  };
}

function handleAdd(listId, title, notes, due) {
  var cleanTitle = title ? String(title).trim() : '';
  if (!cleanTitle) {
    return { ok: false, error: 'Missing task title.' };
  }
  var targetListId = (!listId || listId === 'ALL') ? '@default' : listId;
  var payload = {
    title: cleanTitle
  };
  if (notes) {
    payload.notes = String(notes);
  }
  if (due && /^\d{4}-\d{2}-\d{2}$/.test(String(due))) {
    payload.due = String(due) + 'T00:00:00.000Z';
  }
  var created = Tasks.Tasks.insert(payload, targetListId);
  return {
    ok: true,
    task: {
      id: created.id,
      listId: targetListId,
      title: created.title || cleanTitle,
      notes: created.notes || '',
      due: created.due || '',
      status: created.status || 'needsAction'
    }
  };
}

function respond(obj, callback) {
  var json = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(callback)) {
    return ContentService
      .createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService
    .createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}
