# Nearby launch containment

Nearby remains unfinished for commercial launch. Native now defaults LOCAL_COMMUNITY_FEED_V1_ENABLED to false, hiding its existing Nearby and Store Map drawer entries. Web requires an explicit true flag; preview or staging alone cannot enable it. An explicit false in either web flag retains precedence. The existing web route rejects disabled access before authentication or a feed request.

Keep the implementation, opt-in/privacy controls, source records, authenticated service behavior and Planned/Draft contract status. No backend, migration, pricing, identity or location processing changes are included. Explicit opt-in remains available for separately qualified work; this source change grants no activation authority.

Before final release, verify the actual native compiler inputs and effective hosted environment both keep Nearby unavailable. Local defaults and isolated route tests do not establish installed or deployed containment. Existing binaries and deployments retain their original configuration and acceptance status. No build/upload, deployment or remote flag change is authorized by this record.

The proxy denies the disabled Nearby path and descendants with404/no-store/noindex before authentication or rendering. Normal-mode abuse protection still runs first;preview security headers remain. This avoids streamed notFound responses retaining200. Actual compiled response evidence,not just a page-function exception,is mandatory.
