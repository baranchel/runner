Pod::Spec.new do |s|
  s.name           = 'RouteMap'
  s.version        = '1.0.0'
  s.summary        = 'Apple Maps for a run route: still pictures, a live map, place names, and a run as a picture or video'
  s.author         = 'Soleprint'
  s.homepage       = 'https://github.com/baranchel'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'MapKit', 'CoreLocation', 'AVFoundation', 'Photos'
  s.swift_version  = '5.9'
  s.source_files   = '**/*.swift'
end
