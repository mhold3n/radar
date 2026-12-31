import type {
  CompareRepoDetails,
  Doc,
  ListsResponse,
  Repo,
  UserListDetailResponse,
  UserListSummary,
  Viewer,
} from "@/lib/types";

const API = "https://api.github.com";
const GRAPHQL_API = "https://api.github.com/graphql";

export class GithubError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...init.headers,
    },
    cache: "no-store",
  });
  return res;
}

async function json<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const res = await request(token, path, init);
  if (!res.ok) {
    throw new GithubError(res.status, `GitHub ${res.status} on ${path}`);
  }
  return res.json() as Promise<T>;
}

interface RawRepo {
  id: number;
  node_id?: string;
  full_name: string;
  name: string;
  owner: { login: string; avatar_url: string };
  description: string | null;
  language: string | null;
  stargazers_count: number;
  topics?: string[];
  pushed_at: string;
  html_url: string;
}

function mapRepo(raw: RawRepo): Repo {
  return {
    id: raw.id,
    nodeId: raw.node_id,
    fullName: raw.full_name,
    name: raw.name,
    owner: raw.owner.login,
    ownerAvatar: raw.owner.avatar_url,
    description: raw.description,
    language: raw.language,
    stars: raw.stargazers_count,
    topics: raw.topics ?? [],
    pushedAt: raw.pushed_at,
    url: raw.html_url,
  };
}

export async function getViewer(token: string): Promise<Viewer> {
  const raw = await json<{ login: string; name: string | null; avatar_url: string }>(
    token,
    "/user",
  );
  return { login: raw.login, name: raw.name, avatar: raw.avatar_url };
}

export async function searchRepos(
  token: string,
  query: string,
  page: number,
  perPage: number,
): Promise<Repo[]> {
  const params = new URLSearchParams({
    q: query,
    sort: "stars",
    order: "desc",
    per_page: String(perPage),
    page: String(page),
  });
  const data = await json<{ items: RawRepo[] }>(token, `/search/repositories?${params}`);
  return data.items.map(mapRepo);
}

export async function searchReposRecent(
  token: string,
  query: string,
  page: number,
  perPage: number,
): Promise<Repo[]> {
  const params = new URLSearchParams({
    q: query,
    sort: "updated",
    order: "desc",
    per_page: String(perPage),
    page: String(page),
  });
  const data = await json<{ items: RawRepo[] }>(token, `/search/repositories?${params}`);
  return data.items.map(mapRepo);
}

export async function getStarred(
  token: string,
  page: number,
  perPage: number,
): Promise<Repo[]> {
  const data = await json<RawRepo[]>(
    token,
    `/user/starred?per_page=${perPage}&page=${page}`,
  );
  return data.map(mapRepo);
}

export async function getAllStarred(token: string): Promise<Repo[]> {
  const all: Repo[] = [];
  for (let page = 1; ; page++) {
    const res = await request(token, `/user/starred?per_page=100&page=${page}`);
    if (!res.ok) throw new GithubError(res.status, `GitHub ${res.status} on /user/starred`);
    all.push(...((await res.json()) as RawRepo[]).map(mapRepo));
    if (!res.headers.get("link")?.includes('rel="next"')) return all;
  }
}

export async function getFollowing(token: string, limit: number): Promise<string[]> {
  const data = await json<{ login: string }[]>(
    token,
    `/user/following?per_page=${Math.min(limit, 100)}`,
  );
  return data.map((u) => u.login);
}

export async function getTopStarredLanguages(token: string): Promise<string[]> {
  const data = await json<RawRepo[]>(token, "/user/starred?per_page=100");
  return data.map((r) => r.language).filter((l): l is string => Boolean(l));
}

export async function getReadmeHtml(token: string, fullName: string): Promise<string | null> {
  const res = await request(token, `/repos/${fullName}/readme`, {
    headers: { Accept: "application/vnd.github.html" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new GithubError(res.status, `readme ${fullName}`);
  return res.text();
}

export async function isFollowing(token: string, login: string): Promise<boolean> {
  const res = await request(token, `/user/following/${login}`);
  return res.status === 204;
}

export async function getFollowedAmong(token: string, logins: string[]): Promise<string[]> {
  const unique = [...new Set(logins)];
  const results = await Promise.all(
    unique.map(async (login) => ((await isFollowing(token, login)) ? login : null)),
  );
  return results.filter((login): login is string => login !== null);
}

export async function isStarred(token: string, fullName: string): Promise<boolean> {
  const res = await request(token, `/user/starred/${fullName}`);
  return res.status === 204;
}

export async function getStarredAmong(token: string, fullNames: string[]): Promise<string[]> {
  const results = await Promise.all(
    fullNames.map(async (name) => ((await isStarred(token, name)) ? name : null)),
  );
  return results.filter((name): name is string => name !== null);
}

export async function setStar(token: string, fullName: string, starred: boolean) {
  const res = await request(token, `/user/starred/${fullName}`, {
    method: starred ? "PUT" : "DELETE",
    headers: { "Content-Length": "0" },
  });
  if (!res.ok && res.status !== 204) {
    throw new GithubError(res.status, `star ${fullName}`);
  }
}

export async function setFollow(token: string, login: string, following: boolean) {
  const res = await request(token, `/user/following/${login}`, {
    method: following ? "PUT" : "DELETE",
    headers: { "Content-Length": "0" },
  });
  if (!res.ok && res.status !== 204) {
    throw new GithubError(res.status, `follow ${login}`);
  }
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: { message: string; type?: string }[];
}

const RATE_LIMIT_RE = /rate limit|submitted too quickly/i;

async function graphql<T>(
  token: string,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const res = await fetch(GRAPHQL_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/vnd.github+json",
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });

  if (!res.ok) {
    const limited =
      res.status === 429 ||
      (res.status === 403 &&
        (res.headers.has("retry-after") ||
          res.headers.get("x-ratelimit-remaining") === "0" ||
          RATE_LIMIT_RE.test(await res.text())));
    throw limited
      ? new GithubError(429, "GitHub rate limit reached", "rate_limited")
      : new GithubError(res.status, `GitHub GraphQL ${res.status}`);
  }

  const payload = (await res.json()) as GraphQLResponse<T>;
  if (payload.errors?.length) {
    const first = payload.errors[0];
    const msg = first.message || "GitHub GraphQL error";
    if (first.type === "RATE_LIMITED" || RATE_LIMIT_RE.test(msg)) {
      throw new GithubError(429, msg, "rate_limited");
    }
    const isScopeError =
      first.type === "INSUFFICIENT_SCOPES" ||
      first.type === "FORBIDDEN" ||
      /scope|permission|accessible/i.test(msg);
    throw new GithubError(
      isScopeError ? 403 : 502,
      msg,
      isScopeError ? "insufficient_scopes" : first.type,
    );
  }
  if (!payload.data) {
    throw new GithubError(502, "Empty GraphQL response");
  }
  return payload.data;
}

interface GraphQLRepoNode {
  id: string;
  databaseId: number | null;
  nameWithOwner: string;
  name: string;
  owner: { login: string; avatarUrl: string };
  description: string | null;
  primaryLanguage: { name: string } | null;
  stargazerCount: number;
  repositoryTopics: { nodes: { topic: { name: string } }[] };
  pushedAt: string;
  url: string;
}

function mapGraphQLRepo(raw: GraphQLRepoNode): Repo {
  return {
    id: raw.databaseId ?? hashString(raw.id),
    nodeId: raw.id,
    fullName: raw.nameWithOwner,
    name: raw.name,
    owner: raw.owner.login,
    ownerAvatar: raw.owner.avatarUrl,
    description: raw.description,
    language: raw.primaryLanguage?.name ?? null,
    stars: raw.stargazerCount,
    topics: raw.repositoryTopics?.nodes?.map((n) => n.topic.name) ?? [],
    pushedAt: raw.pushedAt,
    url: raw.url,
  };
}

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

const PAGE_INFO = "pageInfo { hasNextPage endCursor }";
const NAME_FIELDS = "nameWithOwner";
const DETAIL_FIELDS = `
  id
  databaseId
  nameWithOwner
  name
  owner {
    login
    avatarUrl
    ... on User { viewerIsFollowing }
    ... on Organization { viewerIsFollowing }
  }
  description
  primaryLanguage { name }
  stargazerCount
  repositoryTopics(first: 5) { nodes { topic { name } } }
  pushedAt
  url
  viewerHasStarred
`;

interface ListItems<T> {
  totalCount: number;
  pageInfo: { hasNextPage: boolean; endCursor: string | null };
  nodes: (T | null)[];
}

/** Every item of a list, starting from its already-fetched first page. */
async function allListItems<T>(
  token: string,
  listId: string,
  first: ListItems<T>,
  fields: string,
): Promise<(T | null)[]> {
  const nodes = [...first.nodes];
  let { hasNextPage, endCursor } = first.pageInfo;
  while (hasNextPage) {
    const data = await graphql<{ node: { items: ListItems<T> } }>(
      token,
      `query ListItemsPage($id: ID!, $after: String) {
        node(id: $id) {
          ... on UserList {
            items(first: 100, after: $after) {
              totalCount
              ${PAGE_INFO}
              nodes { ... on Repository { ${fields} } }
            }
          }
        }
      }`,
      { id: listId, after: endCursor },
    );
    nodes.push(...data.node.items.nodes);
    ({ hasNextPage, endCursor } = data.node.items.pageInfo);
  }
  return nodes;
}

export async function getUserLists(token: string): Promise<ListsResponse> {
  const data = await graphql<{
    viewer: {
      lists: {
        nodes: ({
          id: string;
          name: string;
          description: string | null;
          slug: string;
          isPrivate: boolean;
          items: ListItems<{ nameWithOwner?: string }>;
        } | null)[];
      };
    };
  }>(
    token,
    `query ViewerLists {
      viewer {
        lists(first: 32) {
          nodes {
            id
            name
            description
            slug
            isPrivate
            items(first: 100) {
              totalCount
              ${PAGE_INFO}
              nodes { ... on Repository { ${NAME_FIELDS} } }
            }
          }
        }
      }
    }`,
  );

  const membershipByRepo: Record<string, string[]> = {};
  const lists: UserListSummary[] = [];

  for (const node of data.viewer.lists.nodes) {
    if (!node) continue;
    const itemNodes = await allListItems(token, node.id, node.items, NAME_FIELDS);
    const repoFullNames = itemNodes
      .map((item) => item?.nameWithOwner)
      .filter((name): name is string => Boolean(name));

    for (const fullName of repoFullNames) {
      if (!membershipByRepo[fullName]) membershipByRepo[fullName] = [];
      membershipByRepo[fullName].push(node.id);
    }

    lists.push({
      id: node.id,
      name: node.name,
      description: node.description,
      slug: node.slug,
      isPrivate: node.isPrivate,
      itemCount: node.items.totalCount,
      repoFullNames,
    });
  }

  return { lists, membershipByRepo };
}

type ListRepoNode = GraphQLRepoNode & {
  owner: { viewerIsFollowing?: boolean };
  viewerHasStarred: boolean;
};

export async function getUserListDetail(
  token: string,
  listId: string,
): Promise<UserListDetailResponse> {
  const data = await graphql<{
    node: {
      id: string;
      name: string;
      description: string | null;
      slug: string;
      isPrivate: boolean;
      items: ListItems<ListRepoNode>;
    } | null;
  }>(
    token,
    `query UserListDetail($id: ID!) {
      node(id: $id) {
        ... on UserList {
          id
          name
          description
          slug
          isPrivate
          items(first: 100) {
            totalCount
            ${PAGE_INFO}
            nodes { ... on Repository { ${DETAIL_FIELDS} } }
          }
        }
      }
    }`,
    { id: listId },
  );

  if (!data.node || !data.node.id) {
    throw new GithubError(404, "List not found");
  }

  const nodes = (
    await allListItems(token, listId, data.node.items, DETAIL_FIELDS)
  ).filter((item): item is ListRepoNode => Boolean(item && item.nameWithOwner));
  const items = nodes.map(mapGraphQLRepo);

  const list: UserListSummary = {
    id: data.node.id,
    name: data.node.name,
    description: data.node.description,
    slug: data.node.slug,
    isPrivate: data.node.isPrivate,
    itemCount: data.node.items.totalCount,
    repoFullNames: items.map((r) => r.fullName),
  };

  return {
    list,
    items,
    starredRepos: nodes.filter((n) => n.viewerHasStarred).map((n) => n.nameWithOwner),
    followedOwners: [
      ...new Set(nodes.filter((n) => n.owner.viewerIsFollowing).map((n) => n.owner.login)),
    ],
  };
}

export async function getUncategorized(token: string): Promise<Repo[]> {
  const [stars, { membershipByRepo }] = await Promise.all([
    getAllStarred(token),
    getUserLists(token),
  ]);
  return stars.filter((repo) => !membershipByRepo[repo.fullName]);
}

export async function getRepoNodeId(token: string, fullName: string): Promise<string> {
  const [owner, name] = fullName.split("/");
  const data = await graphql<{ repository: { id: string } | null }>(
    token,
    `query RepoNodeId($owner: String!, $name: String!) {
      repository(owner: $owner, name: $name) {
        id
      }
    }`,
    { owner, name },
  );
  if (!data.repository?.id) {
    throw new GithubError(404, `Repository ${fullName} not found`);
  }
  return data.repository.id;
}

export async function createUserList(
  token: string,
  input: { name: string; description?: string; isPrivate?: boolean },
): Promise<UserListSummary> {
  const data = await graphql<{
    createUserList: {
      userList: {
        id: string;
        name: string;
        description: string | null;
        slug: string;
        isPrivate: boolean;
      };
    };
  }>(
    token,
    `mutation CreateUserList($input: CreateUserListInput!) {
      createUserList(input: $input) {
        userList {
          id
          name
          description
          slug
          isPrivate
        }
      }
    }`,
    {
      input: {
        name: input.name,
        description: input.description || undefined,
        isPrivate: Boolean(input.isPrivate),
      },
    },
  );

  const created = data.createUserList.userList;
  return {
    id: created.id,
    name: created.name,
    description: created.description,
    slug: created.slug,
    isPrivate: created.isPrivate,
    itemCount: 0,
    repoFullNames: [],
  };
}

export async function updateUserListsForItem(
  token: string,
  itemId: string,
  listIds: string[],
): Promise<void> {
  await graphql<{
    updateUserListsForItem: {
      clientMutationId: string | null;
    };
  }>(
    token,
    `mutation UpdateUserListsForItem($input: UpdateUserListsForItemInput!) {
      updateUserListsForItem(input: $input) {
        clientMutationId
      }
    }`,
    {
      input: {
        itemId,
        listIds,
      },
    },
  );
}

export async function getRepoComparisonDetails(
  token: string,
  fullName: string,
): Promise<CompareRepoDetails> {
  const [owner, name] = fullName.split("/");

  const [meta, readmeHtml] = await Promise.all([
    graphql<{
      repository:
        | (GraphQLRepoNode & {
            forkCount: number;
            issues: { totalCount: number };
            watchers: { totalCount: number };
            licenseInfo: { spdxId: string | null; name: string } | null;
            homepageUrl: string | null;
            createdAt: string;
            isArchived: boolean;
            viewerHasStarred: boolean;
            owner: {
              login: string;
              avatarUrl: string;
              viewerIsFollowing?: boolean;
            };
            latestRelease: { tagName: string; publishedAt: string | null } | null;
            languages: {
              totalSize: number;
              edges: { size: number; node: { name: string } }[];
            };
          })
        | null;
    }>(
      token,
      `query CompareRepo($owner: String!, $name: String!) {
        repository(owner: $owner, name: $name) {
          id
          databaseId
          nameWithOwner
          name
          owner {
            login
            avatarUrl
            ... on User {
              viewerIsFollowing
            }
          }
          description
          primaryLanguage {
            name
          }
          stargazerCount
          forkCount
          issues(states: OPEN) {
            totalCount
          }
          watchers {
            totalCount
          }
          licenseInfo {
            spdxId
            name
          }
          homepageUrl
          createdAt
          pushedAt
          url
          isArchived
          viewerHasStarred
          repositoryTopics(first: 8) {
            nodes {
              topic {
                name
              }
            }
          }
          latestRelease {
            tagName
            publishedAt
          }
          languages(first: 5, orderBy: { field: SIZE, direction: DESC }) {
            totalSize
            edges {
              size
              node {
                name
              }
            }
          }
        }
      }`,
      { owner, name },
    ),
    getReadmeHtml(token, fullName).catch(() => null),
  ]);

  if (!meta.repository) {
    throw new GithubError(404, `Repository ${fullName} not found`);
  }

  const r = meta.repository;
  const totalSize = r.languages.totalSize || 1;
  const languages = r.languages.edges.map((edge) => ({
    name: edge.node.name,
    percentage: Math.max(1, Math.round((edge.size / totalSize) * 100)),
  }));

  return {
    repo: mapGraphQLRepo(r),
    forks: r.forkCount,
    openIssues: r.issues.totalCount,
    watchers: r.watchers.totalCount,
    license:
      r.licenseInfo?.spdxId && r.licenseInfo.spdxId !== "NOASSERTION"
        ? r.licenseInfo.spdxId
        : (r.licenseInfo?.name ?? null),
    homepageUrl: r.homepageUrl || null,
    createdAt: r.createdAt,
    isArchived: r.isArchived,
    latestRelease: r.latestRelease,
    languages,
    readmeHtml,
    viewerHasStarred: r.viewerHasStarred,
    viewerIsFollowing: Boolean(r.owner.viewerIsFollowing),
  };
}

/** Adds repos to a list, keeping the lists each repo is already in. */
export async function addReposToList(
  token: string,
  listId: string,
  repos: { fullName: string; nodeId?: string }[],
): Promise<{ filed: string[]; failed: string[] }> {
  const { membershipByRepo } = await getUserLists(token);
  const filed: string[] = [];
  const failed: string[] = [];

  // One at a time: parallel mutations trip GitHub's secondary rate limit.
  for (const [index, repo] of repos.entries()) {
    try {
      const itemId = repo.nodeId || (await getRepoNodeId(token, repo.fullName));
      const listIds = [...new Set([...(membershipByRepo[repo.fullName] ?? []), listId])];
      await updateUserListsForItem(token, itemId, listIds);
      filed.push(repo.fullName);
    } catch (error) {
      if (error instanceof GithubError && (error.status === 429 || error.status === 401)) {
        failed.push(...repos.slice(index).map((r) => r.fullName));
        break;
      }
      failed.push(repo.fullName);
    }
  }
  return { filed, failed };
}

/** Applies a dialog's changes to a repo's current lists and returns the result. */
export async function setRepoLists(
  token: string,
  repo: { fullName: string; nodeId?: string },
  add: string[],
  remove: string[],
): Promise<string[]> {
  const { membershipByRepo } = await getUserLists(token);
  const listIds = [...new Set([...(membershipByRepo[repo.fullName] ?? []), ...add])].filter(
    (id) => !remove.includes(id),
  );
  const itemId = repo.nodeId || (await getRepoNodeId(token, repo.fullName));
  await updateUserListsForItem(token, itemId, listIds);
  return listIds;
}

export async function getOwnRepos(
  token: string,
): Promise<{ repos: string[]; canReadPrivate: boolean }> {
  const path = "/user/repos?affiliation=owner&sort=pushed&per_page=100";
  const res = await request(token, path);
  if (!res.ok) throw new GithubError(res.status, `GitHub ${res.status} on ${path}`);
  const scopes = res.headers.get("x-oauth-scopes") ?? "";
  return {
    repos: ((await res.json()) as { full_name: string }[]).map((r) => r.full_name),
    canReadPrivate: scopes.split(",").some((scope) => scope.trim() === "repo"),
  };
}

const MANIFEST_RE = /(^|\/)(package\.json|pyproject\.toml|requirements\.txt|Cargo\.toml|go\.mod)$/;
const SKIPPED_DIR_RE =
  /(^|\/)(node_modules|vendor|dist|build|target|test|tests|__tests__|examples|fixtures)\//;
const PROJECT_README_LIMIT = 12_000;
const MANIFEST_LIMIT = 4_000;
const CANDIDATE_README_LIMIT = 24_000;

/** One file as evidence; an absent or blank file yields nothing. */
async function readDoc(token: string, url: string, path: string, limit: number): Promise<Doc[]> {
  const res = await request(token, url, {
    headers: { Accept: "application/vnd.github.raw+json" },
  });
  if (res.status === 404) return [];
  if (!res.ok) throw new GithubError(res.status, `GitHub ${res.status} on ${url}`);
  const text = await res.text();
  if (!text.trim()) return [];
  return [{ path, text: text.slice(0, limit), ...(text.length > limit && { truncated: true }) }];
}

async function manifestPaths(token: string, fullName: string): Promise<string[]> {
  const url = `/repos/${fullName}/git/trees/HEAD?recursive=1`;
  const res = await request(token, url);
  // 409: the repository has no commits yet.
  if (res.status === 404 || res.status === 409) return [];
  if (!res.ok) throw new GithubError(res.status, `GitHub ${res.status} on ${url}`);
  const { tree } = (await res.json()) as { tree: { path: string; type: string }[] };
  return tree
    .filter((e) => e.type === "blob" && MANIFEST_RE.test(e.path) && !SKIPPED_DIR_RE.test(e.path))
    .map((e) => e.path)
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
    .slice(0, 10);
}

export async function getProjectDocs(token: string, fullName: string): Promise<Doc[]> {
  const [readme, paths] = await Promise.all([
    readDoc(token, `/repos/${fullName}/readme`, "README", PROJECT_README_LIMIT),
    manifestPaths(token, fullName),
  ]);
  const manifests = await Promise.all(
    paths.map((path) => {
      const encoded = path.split("/").map(encodeURIComponent).join("/");
      return readDoc(token, `/repos/${fullName}/contents/${encoded}`, path, MANIFEST_LIMIT);
    }),
  );
  return [...readme, ...manifests.flat()];
}

export async function getCandidateDocs(token: string, fullName: string): Promise<Doc[]> {
  const [readme, meta] = await Promise.all([
    readDoc(token, `/repos/${fullName}/readme`, "README", CANDIDATE_README_LIMIT),
    json<{ license: { spdx_id: string | null } | null }>(token, `/repos/${fullName}`),
  ]);
  const spdx = meta.license?.spdx_id;
  return spdx && spdx !== "NOASSERTION"
    ? [...readme, { path: "LICENSE", text: `License: ${spdx}` }]
    : readme;
}
