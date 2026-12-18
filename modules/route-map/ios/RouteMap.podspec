Pod::Spec.new do |s|
  s.name           = 'RouteMap'
  s.version        = '1.0.0'
  s.summary        = 'Still pictures of Apple Maps, the background of a run route'
  s.author         = 'Soleprint'
  s.homepage       = 'https://github.com/baranchel'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'MapKit'
  s.swift_version  = '5.9'
  s.source_files   = '**/*.swift'
end
