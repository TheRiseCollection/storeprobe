package com.example

class MainActivity {
    fun onCreate() {
        val consent = UserMessagingPlatform.getConsentInformation(this)
        consent.requestConsentInfoUpdate(this, params, { if (consent.canRequestAds()) MobileAds.initialize(this) }, {})
    }
}
