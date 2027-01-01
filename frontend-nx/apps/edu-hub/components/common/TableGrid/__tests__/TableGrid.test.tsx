import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ColumnDef } from '@tanstack/react-table';

import TableGrid from '..';

jest.mock('next-intl', () => ({
  useTranslations: () => (key: string) => key,
}));

jest.mock('next/router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

interface TestRow {
  id: number;
  name: string;
}

const columns: ColumnDef<TestRow>[] = [
  {
    accessorKey: 'name',
    header: 'Name',
    cell: ({ row }) => <span>{row.original.name}</span>,
  },
];

const table = (
  data: TestRow[],
  loading: boolean,
  preserveRowsWhileLoading = false,
  pageColumns = columns
) => (
  <TableGrid
    columns={pageColumns}
    data={data}
    enablePagination
    error={undefined}
    loading={loading}
    pageIndex={0}
    onPageChange={jest.fn()}
    pageSize={20}
    totalCount={40}
    onPageSizeChange={jest.fn()}
    refetchQueries={[]}
    searchFilter=""
    onSearchFilterChange={jest.fn()}
    showGlobalSearchField={false}
    preserveRowsWhileLoading={preserveRowsWhileLoading}
  />
);

describe('TableGrid loading behavior', () => {
  it('retains cell renderers and their query context until the replacement page settles', () => {
    const attendanceColumns = (sessions: string[]): ColumnDef<TestRow>[] => [{
      accessorKey: 'name',
      header: 'Attendance',
      cell: ({ row }) => (
        <div>
          {row.original.name}
          {sessions.map((session) => <span key={session}>{session}</span>)}
        </div>
      ),
    }];
    const settledColumns = attendanceColumns(['Session 1', 'Session 2']);
    const { rerender } = render(table([{ id: 1, name: 'Previous page' }], false, true, settledColumns));
    const previousCell = screen.getByText('Previous page');

    // The participant query clears its data, including sessions, on a cache miss.
    rerender(table([], true, true, attendanceColumns([])));
    expect(screen.getByText('Session 1')).toBeInTheDocument();
    expect(screen.getByText('Session 2')).toBeInTheDocument();
    expect(screen.getByText('Previous page')).toBe(previousCell);

    // Participants arrive before the separate attendance query has settled.
    rerender(table([{ id: 2, name: 'Next page' }], true, true, attendanceColumns(['New session'])));
    expect(screen.getByText('Previous page')).toBe(previousCell);
    expect(screen.queryByText('New session')).not.toBeInTheDocument();
    expect(screen.getByText('common.table_grid.pagination_text')).toBeInTheDocument();

    rerender(table([{ id: 2, name: 'Next page' }], false, true, attendanceColumns(['New session'])));
    expect(screen.queryByText('Previous page')).not.toBeInTheDocument();
    expect(screen.queryByText('Session 1')).not.toBeInTheDocument();
    expect(screen.getByText('Next page')).toBeInTheDocument();
    expect(screen.getByText('New session')).toBeInTheDocument();
  });

  it('retains the last settled rows when opted in', () => {
    const { rerender } = render(table([{ id: 1, name: 'Previous page' }], false, true));

    rerender(table([], true, true));

    expect(screen.getByText('Previous page')).toBeInTheDocument();
    expect(screen.getByText('Previous page').closest('[inert]')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByText('common.table_grid.pagination_text')).toBeInTheDocument();

    rerender(table([{ id: 2, name: 'Next page' }], false, true));

    expect(screen.queryByText('Previous page')).not.toBeInTheDocument();
    expect(screen.getByText('Next page')).toBeInTheDocument();
    expect(screen.getByText('Next page').closest('[inert]')).not.toBeInTheDocument();
  });

  it('keeps the existing empty loading behavior by default', () => {
    const { rerender } = render(table([{ id: 1, name: 'Previous page' }], false));

    rerender(table([], true));

    expect(screen.queryByText('Previous page')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText('common.table_grid.pagination_text')).not.toBeInTheDocument();
  });
});

describe('TableGrid per-row options', () => {
  it('hides the expand chevron and adds classes for the rows it is told to', () => {
    render(
      <TableGrid<TestRow>
        columns={columns}
        data={[
          { id: 1, name: 'Editable' },
          { id: 2, name: 'Locked' },
        ]}
        enablePagination={false}
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
        expandableRowComponent={() => <div>details</div>}
        canExpandRow={(row) => row.id !== 2}
        rowClassName={(row) => (row.id === 2 ? 'locked-row' : '')}
      />
    );

    // Only the editable row gets an expand button.
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByText('Locked').closest('.locked-row')).toBeInTheDocument();
    expect(screen.getByText('Editable').closest('.locked-row')).not.toBeInTheDocument();
  });

  it('lets an expanded row open its neighbour and marks the row opened last as active', () => {
    Element.prototype.scrollIntoView = jest.fn();
    render(
      <TableGrid<TestRow>
        columns={columns}
        data={[
          { id: 1, name: 'First' },
          { id: 2, name: 'Second' },
          { id: 3, name: 'Third' },
        ]}
        enablePagination={false}
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
        expandableRowComponent={({ row, isActive, expandNext, expandPrevious }) => (
          <div>
            <span>
              details {row.name} {isActive ? 'active' : 'inactive'}
            </span>
            {expandNext && <button onClick={expandNext}>next of {row.name}</button>}
            {expandPrevious && <button onClick={expandPrevious}>previous of {row.name}</button>}
          </div>
        )}
      />
    );

    fireEvent.click(screen.getAllByRole('button', { name: 'common.table_grid.expand_row' })[0]);
    expect(screen.getByText('details First active')).toBeInTheDocument();
    // The first row has no previous one.
    expect(screen.queryByText('previous of First')).not.toBeInTheDocument();

    fireEvent.click(screen.getByText('next of First'));
    expect(screen.queryByText(/details First/)).not.toBeInTheDocument();
    expect(screen.getByText('details Second active')).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

    fireEvent.click(screen.getByText('next of Second'));
    // The last row has no next one.
    expect(screen.getByText('details Third active')).toBeInTheDocument();
    expect(screen.queryByText('next of Third')).not.toBeInTheDocument();
  });

  it('opens the row it is asked to, again after the user closed it', () => {
    Element.prototype.scrollIntoView = jest.fn();
    const grid = (openRowRequest: { rowId: number } | null) => (
      <TableGrid<TestRow>
        columns={columns}
        data={[
          { id: 1, name: 'First' },
          { id: 2, name: 'Second' },
        ]}
        enablePagination={false}
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
        openRowRequest={openRowRequest}
        expandableRowComponent={({ row }) => <div>details {row.name}</div>}
      />
    );
    const { rerender } = render(grid(null));
    expect(screen.queryByText(/^details/)).not.toBeInTheDocument();

    const request = { rowId: 2 };
    rerender(grid(request));
    expect(screen.getByText('details Second')).toBeInTheDocument();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'common.table_grid.collapse_row' }));
    rerender(grid(request));
    expect(screen.queryByText('details Second')).not.toBeInTheDocument();

    rerender(grid({ rowId: 2 }));
    expect(screen.getByText('details Second')).toBeInTheDocument();
  });
});

/** jsdom has no matchMedia; answer every query with `matches`. */
const mockMatchMedia = (matches: boolean) => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches,
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }),
  });
};

describe('TableGrid responsive options', () => {
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  const responsiveColumns: ColumnDef<TestRow>[] = [
    ...columns,
    {
      id: 'extra',
      header: 'Extra',
      meta: { hideBelow: 'xl' },
      cell: () => <span>extra cell</span>,
    },
  ];

  const renderGrid = (props: Partial<React.ComponentProps<typeof TableGrid<TestRow>>> = {}) =>
    render(
      <TableGrid<TestRow>
        columns={responsiveColumns}
        data={[{ id: 1, name: 'Row one' }]}
        enablePagination={false}
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
        {...props}
      />
    );

  it('shows every column when the screen size is unknown', () => {
    renderGrid();
    expect(screen.getByText('Extra')).toBeInTheDocument();
    expect(screen.getByText('extra cell')).toBeInTheDocument();
  });

  it('drops columns marked hideBelow on narrower screens', () => {
    mockMatchMedia(true);
    renderGrid();
    expect(screen.queryByText('Extra')).not.toBeInTheDocument();
    expect(screen.queryByText('extra cell')).not.toBeInTheDocument();
    expect(screen.getByText('Row one')).toBeInTheDocument();
  });

  it('also drops hideBelow columns that are keyed by a nested accessor', () => {
    mockMatchMedia(true);
    renderGrid({
      columns: [
        ...columns,
        { accessorKey: 'owner.name', header: 'Owner', meta: { hideBelow: 'xl' }, cell: () => 'owner cell' },
      ],
    });
    expect(screen.queryByText('Owner')).not.toBeInTheDocument();
    expect(screen.queryByText('owner cell')).not.toBeInTheDocument();
  });

  it('renders the mobile card summary on phones when one is provided', () => {
    mockMatchMedia(true);
    renderGrid({ renderMobileRow: (row) => <span>card {row.name}</span> });
    expect(screen.getByText('card Row one')).toBeInTheDocument();
    expect(screen.queryByText('Name')).not.toBeInTheDocument();
  });

  it('replaces the missing header row on phones with select-all and sort controls', () => {
    mockMatchMedia(true);
    renderGrid({
      columns: [{ ...columns[0], enableSorting: true }],
      renderMobileRow: (row) => <span>card {row.name}</span>,
      bulkActions: [{ value: 'email', label: 'Email' }],
      onBulkAction: jest.fn(),
    });

    expect(screen.getByText('common.table_grid.sort_default')).toBeInTheDocument();
    expect(screen.queryByText('common.table_grid.selected_count')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('common.table_grid.select_all'));

    // The toolbar turns into the selection bar with the count.
    expect(screen.getByText('common.table_grid.selected_count')).toBeInTheDocument();
    expect(screen.getByText('common.table_grid.clear_selection')).toBeInTheDocument();
  });

  it('renders toolbar actions even when the toolbar has nothing else to show', () => {
    renderGrid({ toolbarActions: <button type="button">Export</button> });
    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });
});

describe('TableGrid cell stability', () => {
  it('keeps cell DOM and focus when the caller rebuilds its column definitions', () => {
    const makeColumns = (): ColumnDef<TestRow>[] => [
      { id: 'edit', header: 'Edit', cell: ({ row }) => <input aria-label={`edit ${row.original.name}`} defaultValue="" /> },
    ];
    const grid = (cols: ColumnDef<TestRow>[]) => (
      <TableGrid<TestRow>
        columns={cols}
        data={[{ id: 1, name: 'one' }]}
        enablePagination={false}
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
      />
    );
    const { rerender } = render(grid(makeColumns()));
    const input = screen.getByLabelText('edit one') as HTMLInputElement;
    input.focus();
    input.value = 'typed';

    // A refetch typically yields new column objects with new cell functions.
    rerender(grid(makeColumns()));

    const after = screen.getByLabelText('edit one') as HTMLInputElement;
    expect(after).toBe(input);
    expect(after.value).toBe('typed');
    expect(document.activeElement).toBe(after);
  });
});

describe('TableGrid selection across pages', () => {
  const pageRows: TestRow[] = [
    { id: 1, name: 'Row one' },
    { id: 2, name: 'Row two' },
  ];
  const allRows: TestRow[] = [...pageRows, { id: 3, name: 'Row three' }, { id: 4, name: 'Row four' }];

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const paged = (props: Partial<React.ComponentProps<typeof TableGrid<TestRow>>> = {}) => (
      <TableGrid<TestRow>
        columns={columns}
        data={pageRows}
        enablePagination
        error={undefined}
        loading={false}
        pageIndex={0}
        onPageChange={jest.fn()}
        pageSize={2}
        totalCount={allRows.length}
        onPageSizeChange={jest.fn()}
        refetchQueries={[]}
        searchFilter=""
        onSearchFilterChange={jest.fn()}
        showGlobalSearchField={false}
        bulkActions={[{ value: 'email', label: 'Email' }]}
        {...props}
      />
  );
  const renderPaged = (props: Partial<React.ComponentProps<typeof TableGrid<TestRow>>> = {}) =>
    render(paged(props));

  /** A loadAllRows whose result the test hands out, to act while the request is running. */
  const deferredLoader = () => {
    let resolve: (rows: TestRow[]) => void = () => undefined;
    const loadAllRows = jest.fn(
      () => new Promise<TestRow[]>((done) => {
        resolve = done;
      })
    );
    return { loadAllRows, resolve: (rows: TestRow[]) => resolve(rows) };
  };

  const runBulkAction = () => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'common.table_grid.bulk_action' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByText('Email'));
  };

  it('offers to select every matching row once the whole page is selected', async () => {
    const onBulkAction = jest.fn().mockResolvedValue(undefined);
    const loadAllRows = jest.fn().mockResolvedValue(allRows);
    renderPaged({ onBulkAction, loadAllRows });

    expect(screen.queryByText('common.table_grid.page_all_selected')).not.toBeInTheDocument();

    // The header checkbox selects the page only.
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.getByText('common.table_grid.page_all_selected')).toBeInTheDocument();

    fireEvent.click(screen.getByText('common.table_grid.select_all_matching'));
    await waitFor(() =>
      expect(screen.queryByText('common.table_grid.page_all_selected')).not.toBeInTheDocument()
    );
    expect(loadAllRows).toHaveBeenCalledTimes(1);

    runBulkAction();
    await waitFor(() => expect(onBulkAction).toHaveBeenCalledWith('email', allRows));
  });

  it('keeps the page selected and reports when loading all rows fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const onBulkAction = jest.fn().mockResolvedValue(undefined);
    renderPaged({ onBulkAction, loadAllRows: jest.fn().mockRejectedValue(new Error('network')) });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('common.table_grid.select_all_matching'));

    expect(await screen.findByText('common.table_grid.select_all_matching_error')).toBeInTheDocument();
    runBulkAction();
    await waitFor(() => expect(onBulkAction).toHaveBeenCalledWith('email', pageRows));
  });

  it('drops the loaded rows when the selection was cleared while they were loading', async () => {
    const { loadAllRows, resolve } = deferredLoader();
    renderPaged({ onBulkAction: jest.fn(), loadAllRows });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('common.table_grid.select_all_matching'));
    fireEvent.click(screen.getByText('common.table_grid.clear_selection'));

    await act(async () => resolve(allRows));
    expect(screen.queryByText('common.table_grid.selected_count')).not.toBeInTheDocument();
  });

  it('drops the loaded rows when the query changed while they were loading', async () => {
    const onBulkAction = jest.fn().mockResolvedValue(undefined);
    const { loadAllRows, resolve } = deferredLoader();
    const { rerender } = renderPaged({ onBulkAction, loadAllRows });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('common.table_grid.select_all_matching'));
    // A new search hands the table a new loader.
    rerender(paged({ onBulkAction, loadAllRows: jest.fn().mockResolvedValue([]) }));

    await act(async () => resolve(allRows));
    runBulkAction();
    await waitFor(() => expect(onBulkAction).toHaveBeenCalledWith('email', pageRows));
  });

  it('still offers to select all when rows of another search fill up the selection', () => {
    const loadAllRows = jest.fn().mockResolvedValue(allRows);
    const otherSearch: TestRow[] = [
      { id: 10, name: 'Other one' },
      { id: 11, name: 'Other two' },
    ];
    const { rerender } = render(paged({ onBulkAction: jest.fn(), loadAllRows, data: otherSearch }));
    fireEvent.click(screen.getAllByRole('checkbox')[0]);

    rerender(paged({ onBulkAction: jest.fn(), loadAllRows }));
    fireEvent.click(screen.getAllByRole('checkbox')[0]);

    // 4 rows are selected and 4 match, but only 2 of the matching ones.
    expect(screen.getByText('common.table_grid.select_all_matching')).toBeInTheDocument();
  });

  it('says so when fewer rows than the total could be loaded', async () => {
    renderPaged({ onBulkAction: jest.fn(), loadAllRows: jest.fn().mockResolvedValue(allRows.slice(0, 3)) });

    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    fireEvent.click(screen.getByText('common.table_grid.select_all_matching'));

    expect(await screen.findByText('common.table_grid.select_all_matching_partial')).toBeInTheDocument();
    expect(screen.queryByText('common.table_grid.select_all_matching')).not.toBeInTheDocument();
  });

  it('does not offer to select all rows without a way to load them', () => {
    renderPaged({ onBulkAction: jest.fn() });
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.queryByText('common.table_grid.page_all_selected')).not.toBeInTheDocument();
  });
});

describe('TableGrid pagination', () => {
  const rows: TestRow[] = [1, 2, 3, 4].map((id) => ({ id, name: `Row ${id}` }));

  const secondPage = (data: TestRow[]) => (
    <TableGrid
      columns={columns}
      data={data}
      enablePagination
      error={undefined}
      loading={false}
      pageIndex={1}
      onPageChange={jest.fn()}
      pageSize={2}
      totalCount={rows.length}
      onPageSizeChange={jest.fn()}
      refetchQueries={[]}
      searchFilter=""
      onSearchFilterChange={jest.fn()}
      showGlobalSearchField={false}
    />
  );

  it('shows a page the server already paged, even without server-side sorting', () => {
    render(secondPage(rows.slice(2, 4)));

    expect(screen.getByText('Row 3')).toBeInTheDocument();
    expect(screen.getByText('Row 4')).toBeInTheDocument();
  });

  it('pages through all rows itself when it was given all of them', () => {
    render(secondPage(rows));

    expect(screen.queryByText('Row 1')).not.toBeInTheDocument();
    expect(screen.getByText('Row 3')).toBeInTheDocument();
    expect(screen.getByText('Row 4')).toBeInTheDocument();
  });
});
