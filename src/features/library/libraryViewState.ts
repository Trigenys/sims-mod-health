import type { PageSize } from "../../components/ui/PaginationBar";

export type LibraryFilters = {
  status: string;
  category: string;
  creator: string;
  source: string;
  kind: string;
  identification: string;
  enabled: string;
};

export type LibrarySortKey =
  | "name_asc"
  | "name_desc"
  | "status_priority"
  | "creator_asc"
  | "kind_script_first";

export type LibraryViewState = {
  query: string;
  filters: LibraryFilters;
  sort: LibrarySortKey;
  page: number;
  pageSize: PageSize;
  virtualized: boolean;
  scrollY: number;
};

export const initialLibraryFilters: LibraryFilters = {
  status: "All",
  category: "All",
  creator: "All",
  source: "All",
  kind: "All",
  identification: "All",
  enabled: "All"
};

export const initialLibraryViewState: LibraryViewState = {
  query: "",
  filters: initialLibraryFilters,
  sort: "name_asc",
  page: 1,
  pageSize: 50,
  virtualized: false,
  scrollY: 0
};
