export type FeedTab =
  | "foryou"
  | "trending"
  | "following"
  | "stars"
  | "lists"
  | "compare";

export interface Repo {
  id: number;
  nodeId?: string;
  fullName: string;
  name: string;
  owner: string;
  ownerAvatar: string;
  description: string | null;
  language: string | null;
  stars: number;
  topics: string[];
  pushedAt: string;
  url: string;
}

export interface Viewer {
  login: string;
  name: string | null;
  avatar: string;
}

export interface FeedResponse {
  items: Repo[];
  nextPage: number | null;
  followedOwners: string[];
  starredRepos: string[];
}

export interface Profile {
  languageWeights: Record<string, number>;
  following: string[];
}

export interface UserListSummary {
  id: string;
  name: string;
  description: string | null;
  slug: string;
  isPrivate: boolean;
  itemCount: number;
  repoFullNames: string[];
}

export interface ListsResponse {
  lists: UserListSummary[];
  /** Map of repo fullName ("owner/name") -> array of GitHub UserList IDs */
  membershipByRepo: Record<string, string[]>;
}

export interface UserListDetailResponse {
  list: UserListSummary;
  items: Repo[];
  followedOwners: string[];
  starredRepos: string[];
}

export interface CompareRepoDetails {
  repo: Repo;
  forks: number;
  openIssues: number;
  watchers: number;
  license: string | null;
  homepageUrl: string | null;
  createdAt: string;
  isArchived: boolean;
  latestRelease: { tagName: string; publishedAt: string | null } | null;
  languages: { name: string; percentage: number }[];
  readmeHtml: string | null;
  viewerHasStarred: boolean;
  viewerIsFollowing: boolean;
}

export type Verdict = "fits" | "partly" | "no" | "unknown";

/** A source file sent to the model as evidence. */
export interface Doc {
  path: string;
  text: string;
  truncated?: boolean;
}

export interface Quote {
  source: string;
  text: string;
}

export interface FitResult {
  verdict: Verdict;
  reason: string;
  projectQuotes: Quote[];
  candidateQuotes: Quote[];
  truncated: string[];
}
