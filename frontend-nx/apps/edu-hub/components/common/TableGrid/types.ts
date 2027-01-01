import { ApolloError, DocumentNode } from '@apollo/client';
import { ColumnDef, SortingState } from '@tanstack/react-table';
import { ReactElement, ReactNode } from 'react';

import { AuthRoles } from '../../../types/enums';

export interface BaseRow {
  id: number;
}

export type TableGridSortMapping =
  | string
  | Record<string, any>
  | Array<string | Record<string, any>>
  | null;

export interface BulkAction {
  value: string;
  label: string;
  group?: string; // Optional group name for grouping menu items
  disabled?: boolean;
  disabledReason?: string;
  requiresSelection?: boolean;
}

export interface TableGridFilterOption {
  value: string;
  label: string;
}

/**
 * A multi-select filter rendered in the TableGrid toolbar. The caller owns the selection and
 * translates it into query variables, so the same control works for client- and server-side
 * filtering. Selecting several options is meant as "any of them" (a facet), which is why the
 * control is a checkbox list rather than a single-choice dropdown.
 */
export interface TableGridFilter {
  id: string;
  label: string;
  options: TableGridFilterOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
}

/** What TableGrid passes to an expanded row. */
export interface ExpandedRowProps<T> {
  row: T;
  /** The row opened last. Only this one should react to keyboard shortcuts. */
  isActive?: boolean;
  /** Close this row and open the next / previous one on the page. Undefined at the edge of the page. */
  expandNext?: () => void;
  expandPrevious?: () => void;
}

export interface TableGridProps<T extends BaseRow> {
  addButtonText?: string;
  /** When set, the add button is disabled and this text explains why. */
  addButtonDisabledHint?: string | null;
  data: T[];
  columns: ColumnDef<T>[];
  deleteMutation?: DocumentNode;
  deleteIdType?: 'number' | 'uuidString';
  /** Overrides the Hasura role used for deleteMutation (defaults to the current session role). */
  role?: AuthRoles;
  generateDeletionConfirmationQuestion?: (row: T) => string;
  enablePagination?: boolean;
  error: ApolloError | null | undefined;
  expandableRowComponent?: (props: ExpandedRowProps<T>) => ReactElement<any> | null;
  /**
   * Opens the expandable row of `rowId` and scrolls to it, e.g. for a link to a setting in it. Every
   * new object is a new request, so the same row can be opened again after the user closed it.
   */
  openRowRequest?: { rowId: number } | null;
  loading: boolean;
  pageSize?: number;
  refetchQueries: string[];
  showCheckbox?: boolean;
  showGlobalSearchField?: boolean;
  onAddButtonClick?: () => void;
  /**
   * Runs a bulk action on the selected rows. The row selection is only cleared once the action
   * succeeded, so a handler must reject (or resolve to `false` when it did not do anything) to
   * keep the rows marked for a retry.
   */
  onBulkAction?: (action: string, selectedRows: T[]) => void | boolean | Promise<void | boolean>;
  bulkActions?: BulkAction[];
  totalCount?: number;
  pageIndex: number;
  onPageChange: (index: number) => void;
  searchFilter: string;
  onSearchFilterChange: (value: string) => void;
  onPageSizeChange?: (size: number) => void;
  availablePageSizes?: number[];
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState | ((prev: SortingState) => SortingState)) => void;
  /** When true, uses reduced row padding for more compact table layout */
  compactRows?: boolean;
  /**
   * Card summary of a row for phones (< 768px). When given, TableGrid renders one card per row
   * there instead of the grid; the expand button, expanded content and delete stay built in.
   */
  renderMobileRow?: (row: T) => ReactNode;
  /** Keep the last settled page mounted while replacement rows are loading. */
  preserveRowsWhileLoading?: boolean;
  /** Navigate to full-page editor on chevron click (mutually exclusive with expandableRowComponent). */
  rowHref?: (row: T) => string;
  onRowNavigate?: (row: T) => void;
  /** When false, the row delete control is disabled (TableGrid delete column). */
  canDeleteRow?: (row: T) => boolean;
  /**
   * Hover label of the row delete control, e.g. why it is disabled (none by default). On phones a
   * disabled control shows it as text below the button instead.
   */
  deleteButtonTooltip?: (row: T) => string | null | undefined;
  /** When false, the row delete control is not rendered at all (e.g. rows owned elsewhere). */
  showDeleteForRow?: (row: T) => boolean;
  /** When false, the row has no expand chevron (expandableRowComponent mode). */
  canExpandRow?: (row: T) => boolean;
  /** Extra classes for a primary row's background cell, e.g. to mark read-only rows. */
  rowClassName?: (row: T) => string;
  /** GraphQL variable name for delete mutation (default: id). */
  deleteVariableName?: string;
  /** Return an error message when delete response indicates failure (e.g. Hasura actions). */
  validateDeleteResult?: (data: unknown) => string | null;
  /**
   * Alternative to deleteMutation for rows whose deletion is not a single mutation (e.g. a
   * database mutation plus a Hasura action). Rejecting surfaces the error dialog, so callers
   * should throw when a step reports failure. Refetching is the caller's job here.
   */
  onRowDelete?: (row: T) => Promise<void>;
  /** Multi-select filters rendered in the toolbar next to the search field. */
  filters?: TableGridFilter[];
  /** Extra controls rendered in the toolbar right after the bulk-action select. */
  toolbarActions?: ReactNode;
  /**
   * Loads every row matching the current search and filters, across all pages. When given, the
   * table offers to extend a selection of the whole page to all `totalCount` rows. Keep it stable
   * (useCallback) per query: a new function counts as a new query and drops a running request.
   */
  loadAllRows?: () => Promise<T[]>;
}

export interface UseTableGridProps<V> {
  queryHook: any; // useRoleQuery or useAdminQuery
  query: DocumentNode;
  queryVariables?: V;
  pageSize?: number;
  debounceMs?: number; // Configurable debounce time in milliseconds
  refetchFilter?: (searchFilter: string) => Record<string, any>;
  sortColumnMapper?: (columnId: string) => TableGridSortMapping;
  defaultSort?: Record<string, any>[]; // Default sort when no user sorting is applied
} 

export interface TableGridDeleteButtonProps {
  /** Required unless onDelete is given. */
  deleteMutation?: DocumentNode;
  id: string | number;
  refetchQueries: string[];
  idType: 'number' | 'uuidString';
  deletionConfirmationQuestion?: string;
  /** Overrides the Hasura role used for the delete mutation (defaults to the current session role). */
  role?: AuthRoles;
  deleteVariableName?: string;
  disabled?: boolean;
  validateDeleteResult?: (data: unknown) => string | null;
  /** Runs instead of deleteMutation; a rejection is shown in the error dialog. */
  onDelete?: () => Promise<void>;
  /** Called once the deletion succeeded. */
  onDeleted?: () => void;
  /** Renders a text button with this label instead of the bare bin icon (e.g. in mobile cards). */
  label?: string;
  /** Hover label of the bin icon; below a disabled text button it is shown as a hint. */
  tooltip?: string | null;
}
