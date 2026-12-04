package de.halbmann.sam.api.entity.shared;

import java.util.List;
import lombok.Data;

/**
 * One page of a list: the page's items, the page number, the number of items on it ({@code size})
 * and the number of items in the whole list ({@code totalCount}).
 *
 * @param <T> the type of the elements in {@code data}
 */
@Data
public class PaginatedResponse<T> {

    private List<T> data;

    private int page;
    private int size;
    private long totalCount;

    /** Page {@code page} of a list of {@code totalCount} items, holding {@code data}. */
    public static <T> PaginatedResponse<T> of(final List<T> data, final int page, final long totalCount) {
        final PaginatedResponse<T> response = new PaginatedResponse<>();
        response.setData(data);
        response.setPage(page);
        response.setSize(data.size());
        response.setTotalCount(totalCount);
        return response;
    }

    /** A list that isn't paged: every item on page 0. */
    public static <T> PaginatedResponse<T> all(final List<T> data) {
        return of(data, 0, data.size());
    }
}
