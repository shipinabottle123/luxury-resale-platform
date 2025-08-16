'use client';

import { Product } from '@/lib/api/search';
import ProductCard from './ProductCard';
import { useSearchStore } from '@/lib/store/search';
import { Loader2 } from 'lucide-react';

interface ProductGridProps {
  products: Product[];
}

export default function ProductGrid({ products }: ProductGridProps) {
  const { loadMore, isLoading, total, page, pageSize } = useSearchStore();
  const hasMore = products.length < total;

  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>

      {hasMore && (
        <div className="mt-8 flex justify-center">
          <button
            onClick={loadMore}
            disabled={isLoading}
            className="px-6 py-3 bg-black text-white rounded-md hover:bg-gray-900 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading...
              </>
            ) : (
              `Load More (${products.length} of ${total})`
            )}
          </button>
        </div>
      )}
    </>
  );
}