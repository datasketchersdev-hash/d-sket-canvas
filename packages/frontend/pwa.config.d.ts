export declare const pwaRuntimeCaching: {
    urlPattern: RegExp;
    handler: "CacheFirst";
    options: {
        cacheName: string;
        expiration: {
            maxEntries: number;
            maxAgeSeconds: number;
        };
        cacheableResponse: {
            statuses: number[];
        };
    };
}[];
export declare const pwaWorkboxConfig: {
    globPatterns: string[];
    navigateFallback: string;
    navigateFallbackDenylist: RegExp[];
    runtimeCaching: {
        urlPattern: RegExp;
        handler: "CacheFirst";
        options: {
            cacheName: string;
            expiration: {
                maxEntries: number;
                maxAgeSeconds: number;
            };
            cacheableResponse: {
                statuses: number[];
            };
        };
    }[];
};
