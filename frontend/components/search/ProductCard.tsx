'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Product } from '@/lib/api/search';
import { Heart, ExternalLink, Clock } from 'lucide-react';
import { useSearchStore } from '@/lib/store/search';

interface ProductCardProps {
  product: Product;
}

export default function ProductCard({ product }: ProductCardProps) {
  const [imageError, setImageError] = useState(false);
  const [isFavorited, setIsFavorited] = useState(product.isFavorite || false);
  const { toggleFavorite } = useSearchStore();

  const handleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsFavorited(!isFavorited);
    await toggleFavorite(product.id);
  };

  const formatPrice = (price: number, currency: string = 'USD') => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(price);
  };

  const getConditionColor = (condition: string) => {
    const colors: Record<string, string> = {
      new: 'bg-green-100 text-green-800',
      excellent: 'bg-blue-100 text-blue-800',
      very_good: 'bg-indigo-100 text-indigo-800',
      good: 'bg-gray-100 text-gray-800',
      fair: 'bg-yellow-100 text-yellow-800',
    };
    return colors[condition] || 'bg-gray-100 text-gray-800';
  };

  const isAuction = product.metadata?.listingType === 'auction';
  const endDate = product.metadata?.endDate;
  const timeLeft = endDate ? new Date(endDate).getTime() - Date.now() : null;
  const daysLeft = timeLeft ? Math.floor(timeLeft / (1000 * 60 * 60 * 24)) : null;

  return (
    <div className="bg-white rounded-lg shadow-sm hover:shadow-lg transition-shadow duration-200 overflow-hidden group">
      <Link href={`/listings/${product.id}`}>
        <div className="relative aspect-square">
          {!imageError && product.images[0] ? (
            <Image
              src={product.images[0]}
              alt={product.title}
              fill
              className="object-cover group-hover:scale-105 transition-transform duration-200"
              onError={() => setImageError(true)}
            />
          ) : (
            <div className="w-full h-full bg-gray-200 flex items-center justify-center">
              <span className="text-gray-400">No image</span>
            </div>
          )}
          
          {/* Favorite button */}
          <button
            onClick={handleFavorite}
            className="absolute top-2 right-2 p-2 bg-white rounded-full shadow-md hover:shadow-lg transition-shadow"
          >
            <Heart
              className={`h-5 w-5 ${
                isFavorited ? 'fill-red-500 text-red-500' : 'text-gray-400'
              }`}
            />
          </button>

          {/* Platform badge */}
          <div className="absolute top-2 left-2">
            <span className="px-2 py-1 bg-black text-white text-xs rounded">
              {product.platform}
            </span>
          </div>

          {/* Discount badge */}
          {product.discount && product.discount > 0 && (
            <div className="absolute bottom-2 left-2">
              <span className="px-2 py-1 bg-red-500 text-white text-xs font-bold rounded">
                -{product.discount}%
              </span>
            </div>
          )}
        </div>

        <div className="p-4">
          {/* Brand */}
          {product.brand && (
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              {product.brand}
            </p>
          )}

          {/* Title */}
          <h3 className="mt-1 text-sm font-medium text-gray-900 line-clamp-2">
            {product.title}
          </h3>

          {/* Condition & Size */}
          <div className="mt-2 flex items-center gap-2">
            <span className={`text-xs px-2 py-0.5 rounded ${getConditionColor(product.condition)}`}>
              {product.condition.replace('_', ' ')}
            </span>
            {product.size && (
              <span className="text-xs text-gray-500">Size: {product.size}</span>
            )}
          </div>

          {/* Price */}
          <div className="mt-3 flex items-center justify-between">
            <div>
              <p className="text-lg font-bold text-gray-900">
                {formatPrice(product.price, product.currency)}
              </p>
              {product.originalPrice && product.originalPrice > product.price && (
                <p className="text-xs text-gray-500 line-through">
                  {formatPrice(product.originalPrice, product.currency)}
                </p>
              )}
            </div>

            {/* Auction info */}
            {isAuction && daysLeft !== null && (
              <div className="flex items-center gap-1 text-xs text-gray-500">
                <Clock className="h-3 w-3" />
                <span>{daysLeft}d left</span>
              </div>
            )}
          </div>

          {/* Seller rating */}
          {product.seller && (
            <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
              <span>{product.seller.name}</span>
              <span>⭐ {product.seller.rating}% ({product.seller.reviewCount})</span>
            </div>
          )}

          {/* View on platform */}
          <div className="mt-3 flex items-center justify-center gap-1 text-xs text-gray-600 hover:text-black">
            <span>View on {product.platform}</span>
            <ExternalLink className="h-3 w-3" />
          </div>
        </div>
      </Link>
    </div>
  );
}